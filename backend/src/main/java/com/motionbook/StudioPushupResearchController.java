package com.motionbook;

import java.util.Map;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

/** Public Studio adapter; the AI service itself remains on the private service network. */
@RestController
@RequestMapping("/api/studio/pushup-research")
public class StudioPushupResearchController {
    private final StudioPushupResearchService research;

    public StudioPushupResearchController(StudioPushupResearchService research) {
        this.research = research;
    }

    @GetMapping("/status")
    public StudioPushupResearchService.ModelStatus status() {
        return research.status();
    }

    @PostMapping(value = "/analyze", consumes = MediaType.MULTIPART_FORM_DATA_VALUE)
    public Map<String, Object> analyze(@RequestParam("video") MultipartFile video) {
        return research.analyze(video);
    }
}
