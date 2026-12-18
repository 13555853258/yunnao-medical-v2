package com.neusoft.cloud_brain_diagnosis.controller;

import com.fasterxml.jackson.databind.JsonNode;
import com.neusoft.cloud_brain_diagnosis.common.annotation.RequireLogin;
import com.neusoft.cloud_brain_diagnosis.common.enums.RoleEnum;
import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import com.neusoft.cloud_brain_diagnosis.feign.TriageAgentClient;
import feign.FeignException;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/triage-agent")
@RequireLogin(RoleEnum.PATIENT)
@RequiredArgsConstructor
public class TriageAgentGateway {
    private final TriageAgentClient agent;

    @PostMapping("/message")
    public Result<JsonNode> message(@RequestBody JsonNode body) {
        try {
            return agent.message(body);
        } catch (FeignException e) {
            return Result.error("AI 导诊暂时不可用，请稍后重试或使用手动挂号");
        }
    }

    @PostMapping("/confirm")
    public Result<JsonNode> confirm(@RequestBody JsonNode body) {
        try {
            return agent.confirm(body);
        } catch (FeignException e) {
            return Result.error("暂未收到预约结果，请重试确认或查看挂号记录");
        }
    }
}
