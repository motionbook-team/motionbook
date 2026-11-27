package com.motionbook.auth;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import org.springframework.context.annotation.Configuration;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.config.annotation.InterceptorRegistry;
import org.springframework.web.servlet.config.annotation.WebMvcConfigurer;

@Configuration
class StudioCredentialCheck implements WebMvcConfigurer {
    private final CurrentMember current;

    StudioCredentialCheck(CurrentMember current) {
        this.current = current;
    }

    @Override
    public void addInterceptors(InterceptorRegistry registry) {
        registry.addInterceptor(new HandlerInterceptor() {
            @Override
            public boolean preHandle(HttpServletRequest request, HttpServletResponse response, Object handler) {
                current.validateIfSignedIn(request);
                return true;
            }
        }).addPathPatterns("/api/studio/model-analyses", "/api/studio/model-analyses/**",
            "/api/studio/pushup-research/**", "/api/analyses/*/result");
    }
}
