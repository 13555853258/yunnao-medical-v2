package com.neusoft.cloud_brain_diagnosis.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.neusoft.cloud_brain_diagnosis.common.annotation.RequireLogin;
import com.neusoft.cloud_brain_diagnosis.common.enums.RoleEnum;
import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import com.neusoft.cloud_brain_diagnosis.feign.TriageAgentClient;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/triage-agent")
@RequireLogin(RoleEnum.PATIENT)
@RequiredArgsConstructor
@Slf4j
public class TriageAgentGateway {
    private final TriageAgentClient agent;

    @PostMapping("/message")
    public Result<JsonNode> message(@RequestBody JsonNode body) {
        try {
            return agent.message(body);
        } catch (FeignException e) {
            log.warn("AI triage message request failed with Feign status {}", e.status());
            return Result.error(messageFailure(e.status()));
        }
    }

    @PostMapping("/confirm")
    public Result<JsonNode> confirm(@RequestBody JsonNode body) {
        try {
            return agent.confirm(body);
        } catch (FeignException e) {
            log.warn("AI triage confirmation request failed with Feign status {}", e.status());
            return Result.error("暂未收到预约结果，请重试确认或查看挂号记录");
        }
    }

    private String messageFailure(int status) {
        if (status == -1 || status == 502 || status == 503 || status == 504) {
            return "暂时无法连接 AI 导诊服务，请稍后重试或使用手动挂号";
        }
        if (status == 429) {
            return "AI 导诊当前较忙，请稍后重试或使用手动挂号";
        }
        return "AI 导诊本次未能完成，请重试或使用手动挂号";
    }
}
