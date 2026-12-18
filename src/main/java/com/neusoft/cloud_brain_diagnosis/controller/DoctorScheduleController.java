package com.neusoft.cloud_brain_diagnosis.controller;

import com.neusoft.cloud_brain_diagnosis.common.annotation.RequireLogin;
import com.neusoft.cloud_brain_diagnosis.common.context.UserContext;
import com.neusoft.cloud_brain_diagnosis.common.enums.RoleEnum;
import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import com.neusoft.cloud_brain_diagnosis.service.DoctorScheduleService;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;
import java.util.List;

@RestController
@RequiredArgsConstructor
@RequestMapping("/api/doctor/my-schedule")
@RequireLogin(RoleEnum.DOCTOR)
public class DoctorScheduleController {
    private final DoctorScheduleService schedule;

    @GetMapping
    public Result<List<DoctorScheduleService.Slot>> list() {
        return Result.success(schedule.doctorSlots(UserContext.getUserId(), true));
    }

    @PutMapping
    public Result<Void> configure(@RequestBody DoctorScheduleService.Edit edit) {
        schedule.configure(UserContext.getUserId(), edit);
        return Result.success();
    }
}
