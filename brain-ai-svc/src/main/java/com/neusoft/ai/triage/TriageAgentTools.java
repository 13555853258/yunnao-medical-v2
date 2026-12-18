package com.neusoft.ai.triage;

import com.neusoft.ai.common.exception.BusinessException;
import com.neusoft.ai.common.result.Result;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.ParameterizedTypeReference;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

@Component
class TriageAgentTools {
    record Department(long id, String name) {}
    record Slot(long slotId, long doctorId, String doctorName, String title, long departmentId,
                String departmentName, LocalDate date, String timeSlot, int remaining) {}
    record Booking(long id, String doctorName, LocalDate date, String timeSlot, String status) {}
    record BookingRequest(long slotId, UUID confirmationId) {}
    record BookingAttempt(int code, String msg, Booking data) {}

    private final RestClient main;

    TriageAgentTools(@Value("${main.service.url:http://localhost:8080}") String mainUrl) {
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(3000);
        factory.setReadTimeout(6000);
        this.main = RestClient.builder().baseUrl(mainUrl).requestFactory(factory).build();
    }

    List<Department> departments() {
        var result = main.get().uri("/api/department/list").retrieve()
                .body(new ParameterizedTypeReference<Result<List<Department>>>() {});
        if (result == null || result.getCode() != 200 || result.getData() == null) {
            throw new BusinessException("暂时无法读取医院科室");
        }
        return result.getData();
    }

    List<Slot> availableSlots(String token, long departmentId, LocalDate date) {
        var result = main.get().uri(uri -> {
            var path = uri.path("/agent-tools/available-slots").queryParam("departmentId", departmentId);
            if (date != null) {
                path.queryParam("date", date);
            }
            return path.build();
        }).headers(headers -> headers.setBearerAuth(token)).retrieve()
                .body(new ParameterizedTypeReference<Result<List<Slot>>>() {});
        if (result == null || result.getCode() != 200 || result.getData() == null) {
            throw new BusinessException(result == null ? "暂时无法读取号源" : result.getMsg());
        }
        return result.getData();
    }

    BookingAttempt book(String token, long slotId, UUID confirmationId) {
        try {
            var result = main.post().uri("/agent-tools/appointment")
                    .headers(headers -> headers.setBearerAuth(token))
                    .body(new BookingRequest(slotId, confirmationId)).retrieve()
                    .body(new ParameterizedTypeReference<Result<Booking>>() {});
            return result == null
                    ? new BookingAttempt(503, "暂未收到预约结果，请重试确认或查看挂号记录", null)
                    : new BookingAttempt(result.getCode(), result.getMsg(), result.getData());
        } catch (RestClientException e) {
            return new BookingAttempt(503, "暂未收到预约结果，请重试确认或查看挂号记录", null);
        }
    }
}
