package com.neusoft.cloud_brain_diagnosis.controller;

import com.neusoft.cloud_brain_diagnosis.common.result.Result;
import com.neusoft.cloud_brain_diagnosis.entity.Department;
import com.neusoft.cloud_brain_diagnosis.service.DepartmentService;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.tags.Tag;
import lombok.RequiredArgsConstructor;
import org.springframework.web.bind.annotation.*;

import java.util.List;

/**
 * 科室管理Controller
 * 公开接口：列表、详情
 */
@RestController
@RequestMapping("/api/department")
@RequiredArgsConstructor
@Tag(name = "科室管理", description = "科室列表与详情")
public class DepartmentController {

    private final DepartmentService departmentService;

    /**
     * 所有科室列表（公开）
     * 按排序号升序排列
     */
    @GetMapping("/list")
    @Operation(summary = "科室列表", description = "公开接口，按排序号返回所有科室")
    public Result<List<Department>> getAllDepartments() {
        return Result.success(departmentService.getAllDepartments());
    }

    /**
     * 科室详情（公开）
     */
    @GetMapping("/detail/{id}")
    @Operation(summary = "科室详情", description = "公开接口，根据ID查询科室详情")
    public Result<Department> getDetail(@PathVariable Long id) {
        return Result.success(departmentService.getDetail(id));
    }

}