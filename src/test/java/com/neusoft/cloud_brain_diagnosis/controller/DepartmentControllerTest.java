package com.neusoft.cloud_brain_diagnosis.controller;

import com.neusoft.cloud_brain_diagnosis.common.exception.BusinessException;
import com.neusoft.cloud_brain_diagnosis.common.util.JwtUtil;
import com.neusoft.cloud_brain_diagnosis.entity.Department;
import com.neusoft.cloud_brain_diagnosis.service.DepartmentService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.autoconfigure.web.servlet.WebMvcTest;
import org.springframework.boot.test.mock.mockito.MockBean;
import org.springframework.http.HttpMethod;
import org.springframework.test.web.servlet.MockMvc;

import java.util.List;

import static org.mockito.ArgumentMatchers.*;
import static org.mockito.Mockito.*;
import static org.springframework.test.web.servlet.request.MockMvcRequestBuilders.*;
import static org.springframework.test.web.servlet.result.MockMvcResultMatchers.*;

/**
 * DepartmentController Web层测试
 * 覆盖：科室列表、详情及已下线路由
 */
@WebMvcTest(DepartmentController.class)
class DepartmentControllerTest {

    @Autowired private MockMvc mockMvc;
    @MockBean private DepartmentService departmentService;
    @MockBean private JwtUtil jwtUtil;

    // ========== 公开接口 ==========

    @Test
    void getAllDepartments_ShouldReturnList() throws Exception {
        Department dept1 = new Department();
        dept1.setId(1L);
        dept1.setName("内科");
        dept1.setSort(1);

        Department dept2 = new Department();
        dept2.setId(2L);
        dept2.setName("外科");
        dept2.setSort(2);

        when(departmentService.getAllDepartments()).thenReturn(List.of(dept1, dept2));

        mockMvc.perform(get("/api/department/list"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.length()").value(2))
                .andExpect(jsonPath("$.data[0].name").value("内科"))
                .andExpect(jsonPath("$.data[1].name").value("外科"));
    }

    @Test
    void getAllDepartments_ShouldReturnEmptyList() throws Exception {
        when(departmentService.getAllDepartments()).thenReturn(List.of());

        mockMvc.perform(get("/api/department/list"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data").isEmpty());
    }

    @Test
    void getDetail_ShouldReturnDepartment() throws Exception {
        Department dept = new Department();
        dept.setId(1L);
        dept.setName("内科");
        dept.setDescription("内科疾病诊疗");

        when(departmentService.getDetail(1L)).thenReturn(dept);

        mockMvc.perform(get("/api/department/detail/1"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.data.name").value("内科"));
    }

    @Test
    void getDetail_ShouldReturn500_WhenNotFound() throws Exception {
        when(departmentService.getDetail(99L))
                .thenThrow(new BusinessException("科室不存在"));

        mockMvc.perform(get("/api/department/detail/99"))
                .andExpect(status().isOk())
                .andExpect(jsonPath("$.code").value(500));
    }

    @ParameterizedTest
    @CsvSource({
            "POST, /api/admin/login",
            "POST, /api/admin/register",
            "GET, /api/admin/ai/operation-overview",
            "GET, /api/admin/ai/knowledge/list",
            "POST, /api/department/add",
            "PUT, /api/department/update",
            "DELETE, /api/department/delete/1"
    })
    void retiredRoutes_ShouldReturnNotFound(String method, String path) throws Exception {
        mockMvc.perform(request(HttpMethod.valueOf(method), path))
                .andExpect(status().isNotFound())
                .andExpect(jsonPath("$.code").value(404));
    }

}
