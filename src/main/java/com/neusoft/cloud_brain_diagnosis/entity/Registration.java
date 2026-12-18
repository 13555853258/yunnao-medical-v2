package com.neusoft.cloud_brain_diagnosis.entity;

import jakarta.persistence.*;
import com.fasterxml.jackson.annotation.JsonIgnore;
import lombok.Data;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.UUID;

@Entity
@Table(name = "registration")
@Data
public class Registration {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    private Long patientId;
    private String patientName;

    private Long doctorId;
    private String doctorName;

    private Long departmentId;
    private String departmentName;

    private LocalDate registrationDate;

    private String timeSlot;

    private String status;

    @JsonIgnore
    private UUID agentConfirmationId;

    @Transient
    private String patientGender;

    @Transient
    private Integer patientAge;

    @Transient
    private String patientPhone;

    @Transient
    private String patientAllergyHistory;

    @Column(updatable = false)
    private LocalDateTime createTime;

    private LocalDateTime updateTime;

    @PrePersist
    protected void onCreate() {
        createTime = LocalDateTime.now();
        updateTime = LocalDateTime.now();
        if (status == null) status = "待就诊";
    }

    @PreUpdate
    protected void onUpdate() {
        updateTime = LocalDateTime.now();
    }
}
