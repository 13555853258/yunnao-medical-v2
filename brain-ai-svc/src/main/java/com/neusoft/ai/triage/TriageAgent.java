package com.neusoft.ai.triage;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.github.benmanes.caffeine.cache.Cache;
import com.github.benmanes.caffeine.cache.Caffeine;
import com.neusoft.ai.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.messages.*;
import org.springframework.ai.tool.function.FunctionToolCallback;
import org.springframework.stereotype.Service;
import java.time.Duration;
import java.time.LocalDate;
import java.util.*;

@Service
@RequiredArgsConstructor
@Slf4j
public class TriageAgent {
    private final TriageAgentTools tools;
    private final TriageChatModel model;
    private final ObjectMapper json;
    private final Cache<UUID, Session> sessions = Caffeine.newBuilder().maximumSize(500)
            .expireAfterAccess(Duration.ofMinutes(30)).build();

    public record MessageRequest(UUID sessionId, String text) {}
    public record Confirmation(UUID sessionId, long slotId) {}
    public record Reply(UUID sessionId, String text, String state,
                        TriageAgentTools.Department department, List<TriageAgentTools.Slot> slots,
                        TriageAgentTools.Booking booking) {}
    private record Search(long departmentId, String date) {}
    private record Create(long slotId) {}
    private record Availability(TriageAgentTools.Department department, List<TriageAgentTools.Slot> slots) {}

    private static final class Session {
        private final UUID id = UUID.randomUUID();
        private final long patientId;
        private final List<Message> history = new ArrayList<>();
        private Availability availability = new Availability(null, List.of());
        private Long confirmationSlot;
        private TriageAgentTools.Booking booking;

        private Session(long patientId) {
            this.patientId = patientId;
        }
    }

    public Reply message(long patientId, String token, MessageRequest request) {
        if (request.text() == null || request.text().isBlank() || request.text().length() > 800) {
            throw new BusinessException("请输入 1 至 800 个字符的症状描述或补充信息");
        }
        var session = session(patientId, request.sessionId());
        synchronized (session) {
            if (session.booking != null || session.confirmationSlot != null) {
                throw new BusinessException("本次导诊已有确认记录，请查看结果或开始新的导诊");
            }
            if (EmergencySymptomGuard.shouldEscalate(request.text().trim())) {
                return urgent(session, request.text().trim());
            }
            var departments = tools.departments();
            String catalog = departments.stream().map(d -> d.id() + "=" + d.name()).reduce((a, b) -> a + "、" + b).orElse("");
            var messages = new ArrayList<Message>();
            messages.add(new SystemMessage("""
                    你是云脑医疗的就医导诊助手。请用中文简洁回答。每轮最多询问一个重点，不要在同一轮列出多组问题。
                    如果描述提示可能存在紧急情况，应优先引导线下急诊或拨打 120，不继续普通预约导诊。
                    不要作诊断、开药或声称已预约。
                    信息足够、且适宜按常规预约时，从给定医院目录选择科室，调用 query_available_slots，
                    可以按用户明确请求的日期查询（yyyy-MM-dd，没有指定时省略 date）。只能引用工具返回的医生和时段。
                    查到号源后只用一句简短提示，引导用户查看页面下方号源列表。不要再次用 Markdown 罗列日期、医生或时段。
                    如果没有号源，说明情况并邀请选择其他日期或使用手动挂号。挂号必须由用户在页面明确确认。
                    今天：%s。医院科室（ID=名称）：%s
                    """.formatted(LocalDate.now(), catalog)));
            messages.addAll(session.history);
            var userMessage = new UserMessage(request.text().trim());
            messages.add(userMessage);
            var search = FunctionToolCallback.builder("query_available_slots",
                            (Search input) -> {
                                var department = departments.stream().filter(d -> d.id() == input.departmentId())
                                        .findFirst().orElseThrow(() -> new BusinessException("科室不存在，请从医院目录选择"));
                                LocalDate date = input.date() == null || input.date().isBlank()
                                        ? null : LocalDate.parse(input.date());
                                return new Availability(department, tools.availableSlots(token, department.id(), date));
                            })
                    .description("根据医院科室 ID 和可选的就诊日期查询真实出诊医生及时段，只返回可预约的号源。")
                    .inputType(Search.class).build();

            var answer = model.chat(messages, session.history.isEmpty() ? null : search, false);
            Availability availability = new Availability(null, List.of());
            if (answer.hasToolCalls()) {
                var call = singleCall(answer, "query_available_slots");
                if (session.history.isEmpty()) {
                    throw new BusinessException("请先补充症状和持续时间");
                }
                String result;
                try {
                    result = search.call(call.arguments());
                    availability = json.readValue(result, Availability.class);
                } catch (JsonProcessingException | RuntimeException e) {
                    throw new BusinessException("此轮号源查询未完成，请重述科室或日期");
                }
                log.info("Triage session {} executed tool {}", session.id, call.name());
                messages.add(answer);
                messages.add(new ToolResponseMessage(List.of(
                        new ToolResponseMessage.ToolResponse(call.id(), call.name(), result))));
                try {
                    answer = model.chat(messages, null, false);
                } catch (BusinessException e) {
                    answer = new AssistantMessage(availability.slots().isEmpty()
                            ? "该科室在所查日期暂无可预约号源。可以告诉我其他就诊日期。"
                            : "已查到该科室的可预约时段，请从下方选择。");
                }
            }
            String text = answer.getText();
            if (text == null || text.isBlank()) {
                text = availability.department() == null ? "请再补充一下症状或持续时间。"
                        : availability.slots().isEmpty() ? "所查日期暂无号源，可以换个日期。" : "请选择下方可预约时段。";
            }
            session.availability = availability;
            session.history.add(userMessage);
            session.history.add(new AssistantMessage(text));
            if (session.history.size() > 16) {
                session.history.subList(0, 2).clear();
            }
            return reply(session, text, !availability.slots().isEmpty() ? "SELECT_SLOT"
                    : availability.department() == null ? "ASKING" : "NO_SLOTS");
        }
    }

    public Reply confirm(long patientId, String token, Confirmation request) {
        if (request.sessionId() == null || request.slotId() <= 0) {
            throw new BusinessException("请选择一个可预约时段后确认");
        }
        var session = session(patientId, request.sessionId());
        synchronized (session) {
            if (session.confirmationSlot != null && !session.confirmationSlot.equals(request.slotId())) {
                throw new BusinessException("请先完成已确认的预约");
            }
            if (session.booking != null) {
                return booked(session);
            }
            var chosen = session.availability.slots().stream().filter(slot -> slot.slotId() == request.slotId())
                    .findFirst().orElseThrow(() -> new BusinessException("请选择导诊当前提供的可预约时段"));
            var create = FunctionToolCallback.builder("create_appointment",
                            (Create input) -> {
                                if (input.slotId() != chosen.slotId()) {
                                    throw new BusinessException("挂号调用与患者确认的时段不一致");
                                }
                                return tools.book(token, chosen.slotId(), session.id);
                            })
                    .description("为已点击确认的患者预约与 slotId 对应的诊疗时段。")
                    .inputType(Create.class).build();
            var answer = model.chat(List.of(new SystemMessage("用户已点击确认。请调用 create_appointment，使用给定 slotId。"),
                    new UserMessage("已确认 slotId=" + chosen.slotId())), create, true);
            var call = singleCall(answer, "create_appointment");
            try {
                if (json.readValue(call.arguments(), Create.class).slotId() != chosen.slotId()) {
                    throw new BusinessException("模型返回的号源与确认不一致，请重试");
                }
                session.confirmationSlot = chosen.slotId();
                var result = json.readValue(create.call(call.arguments()), TriageAgentTools.BookingAttempt.class);
                log.info("Triage session {} executed tool {}, result {}", session.id, call.name(), result.code());
                if (result.code() == 200 && result.data() != null) {
                    session.booking = result.data();
                    return booked(session);
                }
                if (result.code() == 503 || result.code() == 200) {
                    throw new BusinessException("暂未收到预约结果，请重试确认或查看挂号记录");
                }
                session.confirmationSlot = null;
                session.availability = new Availability(session.availability.department(), List.of());
                var refreshed = tools.availableSlots(token, chosen.departmentId(), chosen.date());
                session.availability = new Availability(session.availability.department(), refreshed);
                return reply(session, result.msg() + "。可选择下方其他时段，或输入新的日期。",
                        refreshed.isEmpty() ? "NO_SLOTS" : "SELECT_SLOT");
            } catch (JsonProcessingException e) {
                throw new BusinessException("暂未收到有效预约结果，请重试确认或查看挂号记录");
            }
        }
    }

    private Session session(long patientId, UUID id) {
        if (id == null) {
            var session = new Session(patientId);
            sessions.put(session.id, session);
            return session;
        }
        var session = sessions.getIfPresent(id);
        if (session == null || session.patientId != patientId) {
            throw new BusinessException("导诊会话已失效，请重新开始");
        }
        return session;
    }

    private AssistantMessage.ToolCall singleCall(AssistantMessage answer, String name) {
        if (answer.getToolCalls().size() != 1 || !name.equals(answer.getToolCalls().get(0).name())) {
            throw new BusinessException("模型暂未返回有效工具调用，请重试");
        }
        return answer.getToolCalls().get(0);
    }

    private Reply booked(Session session) {
        return reply(session, "挂号成功，预约编号 " + session.booking.id() + "。", "BOOKED");
    }

    private Reply urgent(Session session, String text) {
        String message = "你描述的情况可能需要立即处理。若相关症状正在发生或情况严重，请立即拨打 120 或前往最近的急诊，不要等待线上导诊。";
        session.availability = new Availability(null, List.of());
        session.history.add(new UserMessage(text));
        session.history.add(new AssistantMessage(message));
        if (session.history.size() > 16) {
            session.history.subList(0, 2).clear();
        }
        log.warn("Triage session {} was directed to emergency care by the symptom safety fallback", session.id);
        return reply(session, message, "URGENT");
    }

    private Reply reply(Session session, String text, String state) {
        return new Reply(session.id, text, state, session.availability.department(),
                session.booking == null ? session.availability.slots() : List.of(), session.booking);
    }
}
