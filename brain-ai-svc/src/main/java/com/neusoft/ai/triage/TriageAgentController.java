package com.neusoft.ai.triage;

import com.neusoft.ai.common.exception.BusinessException;
import com.neusoft.ai.common.result.Result;
import com.neusoft.ai.common.util.JwtUtil;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/triage-agent")
class TriageAgentController {
    private final TriageAgent agent;
    private final JwtUtil jwt;

    @PostMapping("/message")
    Result<TriageAgent.Reply> message(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @RequestHeader(value = "token", required = false) String legacyToken,
                                    @RequestBody TriageAgent.MessageRequest request) {
        String token = token(auth, legacyToken);
        return Result.success(agent.message(patient(token), token, request));
    }

    @PostMapping("/confirm")
    Result<TriageAgent.Reply> confirm(@RequestHeader(value = "Authorization", required = false) String auth,
                                    @RequestHeader(value = "token", required = false) String legacyToken,
                                    @RequestBody TriageAgent.Confirmation request) {
        String token = token(auth, legacyToken);
        return Result.success(agent.confirm(patient(token), token, request));
    }

    private long patient(String token) {
        var claims = jwt.parseToken(token);
        if (claims == null || !"patient".equals(claims.get("role", String.class))) {
            throw new BusinessException(401, "请先登录患者账号");
        }
        try {
            return Long.parseLong(claims.getSubject());
        } catch (NumberFormatException e) {
            throw new BusinessException(401, "患者登录已失效，请重新登录");
        }
    }

    private String token(String auth, String legacyToken) {
        if (auth != null && auth.startsWith("Bearer ")) {
            return auth.substring(7);
        }
        if (legacyToken != null && !legacyToken.isBlank()) {
            return legacyToken;
        }
        throw new BusinessException(401, "请先登录患者账号");
    }
}
