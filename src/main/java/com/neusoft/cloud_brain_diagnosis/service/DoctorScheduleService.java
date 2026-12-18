package com.neusoft.cloud_brain_diagnosis.service;

import com.neusoft.cloud_brain_diagnosis.common.exception.BusinessException;
import lombok.RequiredArgsConstructor;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.List;
import java.util.Map;

@Service
@RequiredArgsConstructor
public class DoctorScheduleService {
    private final JdbcClient jdbc;

    private static final String AVAILABILITY = """
            select s.id as slot_id, s.doctor_id, d.name as doctor_name, d.title,
                   d.department_id, d.department_name, s.visit_date, s.time_slot, s.capacity, s.enabled,
                   greatest(s.capacity - (select count(*) from public.registration r
                       where r.doctor_id = s.doctor_id and r.registration_date = s.visit_date
                         and r.time_slot = s.time_slot and r.status <> '已取消'), 0) as remaining
            from public.doctor_schedule_slot s join public.doctor d on d.id = s.doctor_id
            """;

    public record Slot(long slotId, long doctorId, String doctorName, String title, Long departmentId,
                       String departmentName, LocalDate date, String timeSlot, int capacity,
                       int remaining, boolean enabled) {}

    public record LockedSlot(long id, long doctorId, LocalDate date, String timeSlot,
                             int capacity, boolean enabled) {}

    public record Edit(LocalDate date, String timeSlot, int capacity, boolean enabled) {}

    public Map<String, Object> patientSchedule(long doctorId) {
        List<Slot> availability = doctorSlots(doctorId, false);
        return Map.of("dates", availability.stream().map(Slot::date).distinct().toList(),
                "timeSlots", List.of("上午", "下午"), "availability", availability);
    }

    public List<Slot> doctorSlots(long doctorId, boolean includeDisabled) {
        return jdbc.sql(AVAILABILITY + """
                where s.doctor_id = :doctorId and s.visit_date >= :today
                  and s.visit_date <= :until and (s.enabled or :includeDisabled)
                order by s.visit_date, s.time_slot
                """)
                .param("doctorId", doctorId).param("today", LocalDate.now())
                .param("until", LocalDate.now().plusDays(60)).param("includeDisabled", includeDisabled)
                .query(DoctorScheduleService::mapSlot).list();
    }

    public List<Slot> availableSlots(long departmentId, LocalDate date) {
        LocalDate today = LocalDate.now();
        if (date != null && (date.isBefore(today) || date.isAfter(today.plusDays(60)))) {
            throw new BusinessException("请选择未来 60 天内的就诊日期");
        }
        return jdbc.sql("select * from (" + AVAILABILITY + """
                where d.department_id = :departmentId and s.enabled
                  and s.visit_date between :startDate and :endDate
                ) slots where remaining > 0 order by visit_date, time_slot, doctor_name, slot_id limit 12
                """)
                .param("departmentId", departmentId).param("startDate", date == null ? today : date)
                .param("endDate", date == null ? today.plusDays(6) : date)
                .query(DoctorScheduleService::mapSlot).list();
    }

    @Transactional
    public void configure(long doctorId, Edit edit) {
        LocalDate today = LocalDate.now();
        if (edit.date() == null || edit.date().isBefore(today) || edit.date().isAfter(today.plusDays(60))
                || !("上午".equals(edit.timeSlot()) || "下午".equals(edit.timeSlot()))
                || edit.capacity() < 1 || edit.capacity() > 100) {
            throw new BusinessException("请输入未来 60 天内的日期、上午或下午、以及 1 至 100 个号源");
        }
        jdbc.sql("""
                insert into public.doctor_schedule_slot (doctor_id, visit_date, time_slot, capacity, enabled)
                values (:doctorId, :date, :slot, :capacity, :enabled)
                on conflict (doctor_id, visit_date, time_slot) do update
                set capacity = excluded.capacity, enabled = excluded.enabled
                """).param("doctorId", doctorId).param("date", edit.date()).param("slot", edit.timeSlot())
                .param("capacity", edit.capacity()).param("enabled", edit.enabled()).update();
    }

    public LockedSlot lock(long doctorId, LocalDate date, String timeSlot) {
        return jdbc.sql("""
                select id, doctor_id, visit_date, time_slot, capacity, enabled from public.doctor_schedule_slot
                where doctor_id = :doctorId and visit_date = :date and time_slot = :slot for update
                """).param("doctorId", doctorId).param("date", date).param("slot", timeSlot)
                .query(DoctorScheduleService::mapLocked).optional()
                .orElseThrow(() -> new BusinessException("医生在这个时段没有排班，请重新选择"));
    }

    public LockedSlot find(long slotId) {
        return jdbc.sql("""
                select id, doctor_id, visit_date, time_slot, capacity, enabled from public.doctor_schedule_slot
                where id = :id
                """).param("id", slotId).query(DoctorScheduleService::mapLocked).optional()
                .orElseThrow(() -> new BusinessException("该号源已失效，请重新查询"));
    }

    private static LockedSlot mapLocked(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new LockedSlot(rs.getLong("id"), rs.getLong("doctor_id"), rs.getObject("visit_date", LocalDate.class),
                rs.getString("time_slot"), rs.getInt("capacity"), rs.getBoolean("enabled"));
    }

    private static Slot mapSlot(java.sql.ResultSet rs, int row) throws java.sql.SQLException {
        return new Slot(rs.getLong("slot_id"), rs.getLong("doctor_id"), rs.getString("doctor_name"),
                rs.getString("title"), rs.getObject("department_id", Long.class), rs.getString("department_name"),
                rs.getObject("visit_date", LocalDate.class), rs.getString("time_slot"), rs.getInt("capacity"),
                rs.getInt("remaining"), rs.getBoolean("enabled"));
    }
}
