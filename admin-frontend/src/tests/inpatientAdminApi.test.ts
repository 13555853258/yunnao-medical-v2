import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/api/medicalRecordAdmin', () => ({
  adminRequest: vi.fn().mockResolvedValue({})
}))

import { adminRequest } from '@/api/medicalRecordAdmin'

describe('住院管理 API 契约', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('组织主数据与人员覆盖使用 /v1/inpatient/admin 契约', async () => {
    const { listDepartments, createDepartment, setDepartmentDisabled, listNurseStations, createNurseStation, assignBedNurseStation, upsertStaffCredential, getStaffAuthorization, createCoverageAssignment, cancelCoverageAssignment } = await import('@/api/inpatientAdmin')

    await listDepartments('ops-secret', { campus_id: 'CAMPUS_1', include_disabled: true, limit: 20, offset: 40 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/departments?campus_id=CAMPUS_1&include_disabled=true&limit=20&offset=40'
    )

    await createDepartment('ops-secret', { campus_id: 'CAMPUS_1', name: '呼吸内科' }, 'req-1')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/departments', {
      method: 'POST',
      data: { campus_id: 'CAMPUS_1', name: '呼吸内科' },
      requestId: 'req-1'
    })

    await setDepartmentDisabled('ops-secret', 'DEPT_1', { disabled: true, expected_version: 2, reason: '撤并' }, 'req-2')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/departments/DEPT_1/status', {
      method: 'PATCH',
      data: { disabled: true, expected_version: 2, reason: '撤并' },
      requestId: 'req-2'
    })

    await listNurseStations('ops-secret', { ward_id: 'WARD_1', include_disabled: false, limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/nurse-stations?ward_id=WARD_1&include_disabled=false&limit=20&offset=0'
    )

    await createNurseStation('ops-secret', { ward_id: 'WARD_1', name: '护士站' }, 'req-3')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/nurse-stations', {
      method: 'POST',
      data: { ward_id: 'WARD_1', name: '护士站' },
      requestId: 'req-3'
    })

    await assignBedNurseStation('ops-secret', 'BED_1', { nurse_station_id: 'NS_1', expected_version: 3, reason: '调整' }, 'req-4')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/beds/BED_1/nurse-station', {
      method: 'PATCH',
      data: { nurse_station_id: 'NS_1', expected_version: 3, reason: '调整' },
      requestId: 'req-4'
    })

    await upsertStaffCredential('ops-secret', 'DOC_001', {
      staff_kind: 'DOCTOR',
      job_role: '主治医师',
      status: 'ACTIVE',
      permissions: ['INPATIENT_RECORD_VIEW'],
      valid_from_ms: 0,
      valid_until_ms: 0,
      reason: '入职'
    }, 'req-5')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/staff-credentials/DOC_001', {
      method: 'PUT',
      data: {
        staff_kind: 'DOCTOR',
        job_role: '主治医师',
        status: 'ACTIVE',
        permissions: ['INPATIENT_RECORD_VIEW'],
        valid_from_ms: 0,
        valid_until_ms: 0,
        reason: '入职'
      },
      requestId: 'req-5'
    })

    await getStaffAuthorization('ops-secret', 'DOC_001', { staff_kind: 'DOCTOR', ward_id: 'WARD_1', action: 'INPATIENT_RECORD_VIEW', at_ms: 1700000000000 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/staff-credentials/DOC_001/authorization?staff_kind=DOCTOR&ward_id=WARD_1&action=INPATIENT_RECORD_VIEW&at_ms=1700000000000'
    )

    await createCoverageAssignment('ops-secret', {
      staff_id: 'DOC_002',
      staff_kind: 'DOCTOR',
      ward_id: 'WARD_1',
      coverage_role: '值班覆盖',
      scopes: ['INPATIENT_RECORD_VIEW'],
      valid_from_ms: 1000,
      valid_until_ms: 2000,
      reason: '休假覆盖'
    }, 'req-6')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/coverage-assignments', {
      method: 'POST',
      data: {
        staff_id: 'DOC_002',
        staff_kind: 'DOCTOR',
        ward_id: 'WARD_1',
        coverage_role: '值班覆盖',
        scopes: ['INPATIENT_RECORD_VIEW'],
        valid_from_ms: 1000,
        valid_until_ms: 2000,
        reason: '休假覆盖'
      },
      requestId: 'req-6'
    })

    await cancelCoverageAssignment('ops-secret', 'COV_1', { expected_version: 2, reason: '返岗' }, 'req-7')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/coverage-assignments/COV_1/cancel', {
      method: 'POST',
      data: { expected_version: 2, reason: '返岗' },
      requestId: 'req-7'
    })
  })

  it('病区标准、排班、患者合并与合规查询走对应受控路径', async () => {
    const { listWardStandards, createWardStandard, publishWardStandard, previewWardStandardImpact, migrateInpatientWardStandard, listWardShifts, createWardShift, setWardShiftPublished, listPatientMergeCandidates, createPatientMergeCandidate, decidePatientMergeCandidate, listInpatientAudit, listCaseRevisions } = await import('@/api/inpatientAdmin')

    await listWardStandards('ops-secret', { ward_id: 'WARD_1', status: 'DRAFT', limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/ward-standards?ward_id=WARD_1&status=DRAFT&limit=20&offset=0'
    )

    await createWardStandard('ops-secret', {
      ward_id: 'WARD_1', ward_type: 'GENERAL', supported_care_levels: ['SPECIAL', 'SELF_CARE'],
      config_json: '{}', effective_from_ms: 1800000000000, reason: '标准升级'
    }, 'req-8')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/ward-standards', {
      method: 'POST',
      data: {
        ward_id: 'WARD_1', ward_type: 'GENERAL', supported_care_levels: ['SPECIAL', 'SELF_CARE'],
        config_json: '{}', effective_from_ms: 1800000000000, reason: '标准升级'
      },
      requestId: 'req-8'
    })

    await publishWardStandard('ops-secret', 'STD_1', { expected_version: 1, reason: '发布' }, 'req-9')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/ward-standards/STD_1/publish', {
      method: 'POST',
      data: { expected_version: 1, reason: '发布' },
      requestId: 'req-9'
    })

    await previewWardStandardImpact('ops-secret', 'STD_1')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/ward-standards/STD_1/impact')

    await migrateInpatientWardStandard('ops-secret', 'ENC_1', { standard_id: 'STD_1', expected_version: 5, reason: '迁移' }, 'req-10')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/encounters/ENC_1/ward-standard-migration', {
      method: 'POST',
      data: { standard_id: 'STD_1', expected_version: 5, reason: '迁移' },
      requestId: 'req-10'
    })

    await listWardShifts('ops-secret', { ward_id: 'WARD_1', status: 'PUBLISHED', limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/ward-shifts?ward_id=WARD_1&status=PUBLISHED&limit=20&offset=0'
    )

    await createWardShift('ops-secret', {
      ward_id: 'WARD_1', shift_type: 'NIGHT', coverage_scope: '夜间值守', primary_staff_id: 'DOC_001',
      starts_at_ms: 1000, ends_at_ms: 2000, reason: '排班'
    }, 'req-11')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/ward-shifts', {
      method: 'POST',
      data: {
        ward_id: 'WARD_1', shift_type: 'NIGHT', coverage_scope: '夜间值守', primary_staff_id: 'DOC_001',
        starts_at_ms: 1000, ends_at_ms: 2000, reason: '排班'
      },
      requestId: 'req-11'
    })

    await setWardShiftPublished('ops-secret', 'SHIFT_1', { published: true, expected_version: 1, reason: '发布' }, 'req-12')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/ward-shifts/SHIFT_1/publish', {
      method: 'POST',
      data: { published: true, expected_version: 1, reason: '发布' },
      requestId: 'req-12'
    })

    await listPatientMergeCandidates('ops-secret', { status: 'PENDING', limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/patient-merge-candidates?status=PENDING&limit=20&offset=0'
    )

    await createPatientMergeCandidate('ops-secret', {
      source_patient_id: 'P10002', target_patient_id: 'P10001', reason: '重复建档', evidence_json: '{}'
    }, 'req-13')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/patient-merge-candidates', {
      method: 'POST',
      data: { source_patient_id: 'P10002', target_patient_id: 'P10001', reason: '重复建档', evidence_json: '{}' },
      requestId: 'req-13'
    })

    await decidePatientMergeCandidate('ops-secret', 'PMERGE_1', {
      action: 'APPROVE', expected_version: 2, reason: '核对一致', secondary_actor_id: 'QUALITY_001'
    }, 'req-14')
    expect(adminRequest).toHaveBeenLastCalledWith('ops-secret', '/v1/inpatient/admin/patient-merge-candidates/PMERGE_1/decision', {
      method: 'POST',
      data: { action: 'APPROVE', expected_version: 2, reason: '核对一致', secondary_actor_id: 'QUALITY_001' },
      requestId: 'req-14'
    })

    await listInpatientAudit('ops-secret', { from_ms: 1000, to_ms: 2000, action: 'CREATE', resource_type: 'encounter', resource_id: 'ENC_1', limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/audit?from_ms=1000&to_ms=2000&action=CREATE&resource_type=encounter&resource_id=ENC_1&limit=20&offset=0'
    )

    await listCaseRevisions('ops-secret', 'CASE_1', { limit: 20, offset: 0 })
    expect(adminRequest).toHaveBeenLastCalledWith(
      'ops-secret',
      '/v1/inpatient/admin/cases/CASE_1/revisions?limit=20&offset=0'
    )
  })
})
