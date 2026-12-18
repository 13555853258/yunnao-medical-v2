package com.neusoft.cloud_brain_diagnosis.controller;

import com.neusoft.cloud_brain_diagnosis.common.annotation.RequireLogin;
import com.neusoft.cloud_brain_diagnosis.common.context.UserContext;
import com.neusoft.cloud_brain_diagnosis.common.enums.RoleEnum;
import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import com.neusoft.cloud_brain_diagnosis.entity.Registration;
import com.neusoft.cloud_brain_diagnosis.service.DoctorScheduleService;
import com.neusoft.cloud_brain_diagnosis.service.RegistrationService;
import jakarta.validation.Valid;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Positive;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

// This service-to-service path is outside the public /api/ gateway.
@RestController
@RequiredArgsConstructor
@RequestMapping("/agent-tools")
@RequireLogin(RoleEnum.PATIENT)
public class TriageBookingToolController {
    private final DoctorScheduleService schedule;
    private final RegistrationService registrations;

    public record BookingRequest(@Positive long slotId, @NotNull UUID confirmationId) {}
    public record BookingResult(Long id, String doctorName, LocalDate date, String timeSlot, String status) {}

    @GetMapping("/available-slots")
    public Result<List<DoctorScheduleService.Slot>> available(@RequestParam("departmentId") long departmentId,
                                                              @RequestParam(value = "date", required = false) LocalDate date) {
        return Result.success(schedule.availableSlots(departmentId, date));
    }

    @PostMapping("/appointment")
    public Result<BookingResult> book(@Valid @RequestBody BookingRequest request) {
        var slot = schedule.find(request.slotId());
        Registration registration = new Registration();
        registration.setPatientId(UserContext.getUserId());
        registration.setDoctorId(slot.doctorId());
        registration.setRegistrationDate(slot.date());
        registration.setTimeSlot(slot.timeSlot());
        registration.setAgentConfirmationId(request.confirmationId());
        var saved = registrations.createRegistration(registration);
        return Result.success(new BookingResult(saved.getId(), saved.getDoctorName(), saved.getRegistrationDate(),
                saved.getTimeSlot(), saved.getStatus()));
    }
}
