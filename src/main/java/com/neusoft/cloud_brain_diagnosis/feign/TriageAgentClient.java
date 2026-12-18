package com.neusoft.cloud_brain_diagnosis.feign;

import com.fasterxml.jackson.databind.JsonNode;
import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import org.springframework.cloud.openfeign.FeignClient;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@FeignClient(name = "brain-ai-svc", contextId = "triageAgentClient", url = "${ai.service.url:http://localhost:8081}")
public interface TriageAgentClient {
    @PostMapping("/api/triage-agent/message")
    Result<JsonNode> message(@RequestBody JsonNode body);

    @PostMapping("/api/triage-agent/confirm")
    Result<JsonNode> confirm(@RequestBody JsonNode body);
}
