package com.neusoft.ai.triage;

import com.neusoft.ai.common.exception.BusinessException;
import lombok.extern.slf4j.Slf4j;
import org.springframework.ai.chat.messages.AssistantMessage;
import org.springframework.ai.chat.messages.Message;
import org.springframework.ai.chat.prompt.Prompt;
import org.springframework.ai.openai.OpenAiChatModel;
import org.springframework.ai.openai.OpenAiChatOptions;
import org.springframework.ai.openai.api.OpenAiApi;
import org.springframework.ai.tool.ToolCallback;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.retry.support.RetryTemplate;
import org.springframework.stereotype.Component;
import org.springframework.web.client.RestClient;
import java.util.List;
import java.util.Map;

@Component
@Slf4j
class TriageChatModel {
    private final OpenAiChatModel model;
    private final String modelName;

    TriageChatModel(@Value("${DEEPSEEK_API_KEY:${AI_API_KEY:}}") String apiKey,
                    @Value("${TRIAGE_DEEPSEEK_MODEL:deepseek-chat}") String modelName) {
        this.modelName = modelName;
        if (apiKey.isBlank()) {
            this.model = null;
            return;
        }
        var factory = new SimpleClientHttpRequestFactory();
        factory.setConnectTimeout(5000);
        factory.setReadTimeout(18000);
        this.model = OpenAiChatModel.builder()
                .openAiApi(OpenAiApi.builder().baseUrl("https://api.deepseek.com").apiKey(apiKey)
                        .restClientBuilder(RestClient.builder().requestFactory(factory)).build())
                .retryTemplate(RetryTemplate.builder().maxAttempts(1).build())
                .build();
    }

    AssistantMessage chat(List<Message> messages, ToolCallback callback, boolean requireTool) {
        if (model == null) {
            throw new BusinessException("AI 导诊尚未配置 DeepSeek，请使用手动挂号");
        }
        var settings = OpenAiChatOptions.builder().model(modelName).temperature(0.2).maxTokens(480)
                .internalToolExecutionEnabled(false);
        if (callback != null) {
            settings.toolCallbacks(callback);
            if (requireTool) {
                settings.toolChoice(Map.of("type", "function",
                        "function", Map.of("name", callback.getToolDefinition().name())));
            }
        }
        try {
            var result = model.call(new Prompt(messages, settings.build())).getResult();
            if (result != null && result.getOutput() != null) {
                return result.getOutput();
            }
        } catch (RuntimeException error) {
            // Provider error payloads may contain request data. Only return a generic message.
            log.warn("Triage model call failed ({})", error.getClass().getSimpleName());
        }
        throw new BusinessException("DeepSeek 暂未返回导诊结果，请重试或使用手动挂号");
    }
}
