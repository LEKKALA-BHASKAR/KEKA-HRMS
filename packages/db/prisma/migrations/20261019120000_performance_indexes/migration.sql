-- CreateIndex
CREATE INDEX "allowance_change_requests_employeeId_idx" ON "allowance_change_requests"("employeeId");

-- CreateIndex
CREATE INDEX "applicant_portal_links_tenantId_idx" ON "applicant_portal_links"("tenantId");

-- CreateIndex
CREATE INDEX "applications_candidateId_idx" ON "applications"("candidateId");

-- CreateIndex
CREATE INDEX "asset_reconciliation_lines_tenantId_idx" ON "asset_reconciliation_lines"("tenantId");

-- CreateIndex
CREATE INDEX "asset_requests_assetId_idx" ON "asset_requests"("assetId");

-- CreateIndex
CREATE INDEX "asset_requests_assetTypeId_idx" ON "asset_requests"("assetTypeId");

-- CreateIndex
CREATE INDEX "asset_requests_categoryId_idx" ON "asset_requests"("categoryId");

-- CreateIndex
CREATE INDEX "assets_locationId_idx" ON "assets"("locationId");

-- CreateIndex
CREATE INDEX "assets_poolId_idx" ON "assets"("poolId");

-- CreateIndex
CREATE INDEX "attendance_devices_locationId_idx" ON "attendance_devices"("locationId");

-- CreateIndex
CREATE INDEX "audit_logs_actorId_idx" ON "audit_logs"("actorId");

-- CreateIndex
CREATE INDEX "benefit_eligibility_exceptions_employeeId_idx" ON "benefit_eligibility_exceptions"("employeeId");

-- CreateIndex
CREATE INDEX "benefit_life_events_employeeId_idx" ON "benefit_life_events"("employeeId");

-- CreateIndex
CREATE INDEX "business_units_headId_idx" ON "business_units"("headId");

-- CreateIndex
CREATE INDEX "candidate_communications_candidateId_idx" ON "candidate_communications"("candidateId");

-- CreateIndex
CREATE INDEX "candidate_documents_candidateId_idx" ON "candidate_documents"("candidateId");

-- CreateIndex
CREATE INDEX "candidates_referredById_idx" ON "candidates"("referredById");

-- CreateIndex
CREATE INDEX "career_aspirations_stepId_idx" ON "career_aspirations"("stepId");

-- CreateIndex
CREATE INDEX "career_step_skills_skillId_idx" ON "career_step_skills"("skillId");

-- CreateIndex
CREATE INDEX "comp_budget_pools_tenantId_idx" ON "comp_budget_pools"("tenantId");

-- CreateIndex
CREATE INDEX "comp_calibration_sessions_tenantId_idx" ON "comp_calibration_sessions"("tenantId");

-- CreateIndex
CREATE INDEX "comp_decision_logs_tenantId_idx" ON "comp_decision_logs"("tenantId");

-- CreateIndex
CREATE INDEX "comp_plan_items_employeeId_idx" ON "comp_plan_items"("employeeId");

-- CreateIndex
CREATE INDEX "comp_pool_transfers_tenantId_idx" ON "comp_pool_transfers"("tenantId");

-- CreateIndex
CREATE INDEX "comp_statements_employeeId_idx" ON "comp_statements"("employeeId");

-- CreateIndex
CREATE INDEX "compensation_proposals_employeeId_idx" ON "compensation_proposals"("employeeId");

-- CreateIndex
CREATE INDEX "component_claims_componentId_idx" ON "component_claims"("componentId");

-- CreateIndex
CREATE INDEX "contingent_workers_vendorId_idx" ON "contingent_workers"("vendorId");

-- CreateIndex
CREATE INDEX "contractor_access_tenantId_idx" ON "contractor_access"("tenantId");

-- CreateIndex
CREATE INDEX "contractor_expenses_assignmentId_idx" ON "contractor_expenses"("assignmentId");

-- CreateIndex
CREATE INDEX "contractor_feedback_tenantId_idx" ON "contractor_feedback"("tenantId");

-- CreateIndex
CREATE INDEX "contractor_rate_cards_vendorId_idx" ON "contractor_rate_cards"("vendorId");

-- CreateIndex
CREATE INDEX "courses_skillId_idx" ON "courses"("skillId");

-- CreateIndex
CREATE INDEX "departments_headId_idx" ON "departments"("headId");

-- CreateIndex
CREATE INDEX "dependent_requests_employeeId_idx" ON "dependent_requests"("employeeId");

-- CreateIndex
CREATE INDEX "development_actions_coachingPlanId_idx" ON "development_actions"("coachingPlanId");

-- CreateIndex
CREATE INDEX "development_actions_pipId_idx" ON "development_actions"("pipId");

-- CreateIndex
CREATE INDEX "development_actions_planId_idx" ON "development_actions"("planId");

-- CreateIndex
CREATE INDEX "document_template_revisions_tenantId_idx" ON "document_template_revisions"("tenantId");

-- CreateIndex
CREATE INDEX "email_outbox_tenantId_idx" ON "email_outbox"("tenantId");

-- CreateIndex
CREATE INDEX "employee_awards_awardTypeId_idx" ON "employee_awards"("awardTypeId");

-- CreateIndex
CREATE INDEX "employee_bonuses_bonusTypeId_idx" ON "employee_bonuses"("bonusTypeId");

-- CreateIndex
CREATE INDEX "employee_component_overrides_componentId_idx" ON "employee_component_overrides"("componentId");

-- CreateIndex
CREATE INDEX "employee_contracts_renewedFromId_idx" ON "employee_contracts"("renewedFromId");

-- CreateIndex
CREATE INDEX "employee_documents_documentTypeId_idx" ON "employee_documents"("documentTypeId");

-- CreateIndex
CREATE INDEX "employee_documents_folderId_idx" ON "employee_documents"("folderId");

-- CreateIndex
CREATE INDEX "employee_job_records_jobTitleId_idx" ON "employee_job_records"("jobTitleId");

-- CreateIndex
CREATE INDEX "employee_probations_policyId_idx" ON "employee_probations"("policyId");

-- CreateIndex
CREATE INDEX "employee_reviews_bandId_idx" ON "employee_reviews"("bandId");

-- CreateIndex
CREATE INDEX "employee_time_policies_attendancePolicyId_idx" ON "employee_time_policies"("attendancePolicyId");

-- CreateIndex
CREATE INDEX "employees_bandId_idx" ON "employees"("bandId");

-- CreateIndex
CREATE INDEX "employees_businessUnitId_idx" ON "employees"("businessUnitId");

-- CreateIndex
CREATE INDEX "employees_costCenterId_idx" ON "employees"("costCenterId");

-- CreateIndex
CREATE INDEX "employees_departmentId_idx" ON "employees"("departmentId");

-- CreateIndex
CREATE INDEX "employees_legalEntityId_idx" ON "employees"("legalEntityId");

-- CreateIndex
CREATE INDEX "employees_locationId_idx" ON "employees"("locationId");

-- CreateIndex
CREATE INDEX "employees_noticePeriodPolicyId_idx" ON "employees"("noticePeriodPolicyId");

-- CreateIndex
CREATE INDEX "employees_payGradeId_idx" ON "employees"("payGradeId");

-- CreateIndex
CREATE INDEX "employees_payGroupId_idx" ON "employees"("payGroupId");

-- CreateIndex
CREATE INDEX "employees_workerTypeId_idx" ON "employees"("workerTypeId");

-- CreateIndex
CREATE INDEX "er_appeals_actionId_idx" ON "er_appeals"("actionId");

-- CreateIndex
CREATE INDEX "er_case_notes_tenantId_idx" ON "er_case_notes"("tenantId");

-- CreateIndex
CREATE INDEX "er_evidence_tenantId_idx" ON "er_evidence"("tenantId");

-- CreateIndex
CREATE INDEX "er_investigation_tasks_tenantId_idx" ON "er_investigation_tasks"("tenantId");

-- CreateIndex
CREATE INDEX "er_witnesses_tenantId_idx" ON "er_witnesses"("tenantId");

-- CreateIndex
CREATE INDEX "estimate_lines_billingRoleId_idx" ON "estimate_lines"("billingRoleId");

-- CreateIndex
CREATE INDEX "expense_claims_policyId_idx" ON "expense_claims"("policyId");

-- CreateIndex
CREATE INDEX "expense_policy_categories_categoryId_idx" ON "expense_policy_categories"("categoryId");

-- CreateIndex
CREATE INDEX "fbp_declaration_lines_componentId_idx" ON "fbp_declaration_lines"("componentId");

-- CreateIndex
CREATE INDEX "feedback_aboutEmployeeId_idx" ON "feedback"("aboutEmployeeId");

-- CreateIndex
CREATE INDEX "goals_goalTypeId_idx" ON "goals"("goalTypeId");

-- CreateIndex
CREATE INDEX "helpdesk_categories_businessHoursId_idx" ON "helpdesk_categories"("businessHoursId");

-- CreateIndex
CREATE INDEX "helpdesk_categories_parentId_idx" ON "helpdesk_categories"("parentId");

-- CreateIndex
CREATE INDEX "helpdesk_ticket_articles_articleId_idx" ON "helpdesk_ticket_articles"("articleId");

-- CreateIndex
CREATE INDEX "helpdesk_ticket_articles_tenantId_idx" ON "helpdesk_ticket_articles"("tenantId");

-- CreateIndex
CREATE INDEX "helpdesk_ticket_escalations_ruleId_idx" ON "helpdesk_ticket_escalations"("ruleId");

-- CreateIndex
CREATE INDEX "helpdesk_ticket_tasks_tenantId_idx" ON "helpdesk_ticket_tasks"("tenantId");

-- CreateIndex
CREATE INDEX "helpdesk_tickets_categoryId_idx" ON "helpdesk_tickets"("categoryId");

-- CreateIndex
CREATE INDEX "helpdesk_tickets_closingReasonId_idx" ON "helpdesk_tickets"("closingReasonId");

-- CreateIndex
CREATE INDEX "hr_checklists_templateId_idx" ON "hr_checklists"("templateId");

-- CreateIndex
CREATE INDEX "insight_kpi_targets_tenantId_idx" ON "insight_kpi_targets"("tenantId");

-- CreateIndex
CREATE INDEX "insight_pip_checklist_items_tenantId_idx" ON "insight_pip_checklist_items"("tenantId");

-- CreateIndex
CREATE INDEX "insight_pip_evidence_tenantId_idx" ON "insight_pip_evidence"("tenantId");

-- CreateIndex
CREATE INDEX "insight_pip_objectives_tenantId_idx" ON "insight_pip_objectives"("tenantId");

-- CreateIndex
CREATE INDEX "interview_consents_tenantId_idx" ON "interview_consents"("tenantId");

-- CreateIndex
CREATE INDEX "interview_plans_tenantId_idx" ON "interview_plans"("tenantId");

-- CreateIndex
CREATE INDEX "invoices_projectId_idx" ON "invoices"("projectId");

-- CreateIndex
CREATE INDEX "job_families_parentId_idx" ON "job_families"("parentId");

-- CreateIndex
CREATE INDEX "job_posting_metas_tenantId_idx" ON "job_posting_metas"("tenantId");

-- CreateIndex
CREATE INDEX "job_profiles_familyId_idx" ON "job_profiles"("familyId");

-- CreateIndex
CREATE INDEX "job_profiles_levelId_idx" ON "job_profiles"("levelId");

-- CreateIndex
CREATE INDEX "jobs_flowId_idx" ON "jobs"("flowId");

-- CreateIndex
CREATE INDEX "jobs_requisitionId_idx" ON "jobs"("requisitionId");

-- CreateIndex
CREATE INDEX "journey_template_revisions_tenantId_idx" ON "journey_template_revisions"("tenantId");

-- CreateIndex
CREATE INDEX "journeys_templateId_idx" ON "journeys"("templateId");

-- CreateIndex
CREATE INDEX "kb_article_feedback_tenantId_idx" ON "kb_article_feedback"("tenantId");

-- CreateIndex
CREATE INDEX "kb_article_revisions_tenantId_idx" ON "kb_article_revisions"("tenantId");

-- CreateIndex
CREATE INDEX "kb_articles_categoryId_idx" ON "kb_articles"("categoryId");

-- CreateIndex
CREATE INDEX "learning_certificates_courseId_idx" ON "learning_certificates"("courseId");

-- CreateIndex
CREATE INDEX "learning_requests_courseId_idx" ON "learning_requests"("courseId");

-- CreateIndex
CREATE INDEX "leave_balances_leaveTypeId_idx" ON "leave_balances"("leaveTypeId");

-- CreateIndex
CREATE INDEX "leave_ledger_entries_tenantId_idx" ON "leave_ledger_entries"("tenantId");

-- CreateIndex
CREATE INDEX "leave_plan_types_leaveTypeId_idx" ON "leave_plan_types"("leaveTypeId");

-- CreateIndex
CREATE INDEX "leave_requests_leaveTypeId_idx" ON "leave_requests"("leaveTypeId");

-- CreateIndex
CREATE INDEX "lesson_progress_lessonId_idx" ON "lesson_progress"("lessonId");

-- CreateIndex
CREATE INDEX "loan_policy_assignments_employeeId_idx" ON "loan_policy_assignments"("employeeId");

-- CreateIndex
CREATE INDEX "loan_policy_assignments_payGroupId_idx" ON "loan_policy_assignments"("payGroupId");

-- CreateIndex
CREATE INDEX "loan_policy_rules_categoryId_idx" ON "loan_policy_rules"("categoryId");

-- CreateIndex
CREATE INDEX "loans_categoryId_idx" ON "loans"("categoryId");

-- CreateIndex
CREATE INDEX "loans_policyId_idx" ON "loans"("policyId");

-- CreateIndex
CREATE INDEX "lwf_state_registration_locations_locationId_idx" ON "lwf_state_registration_locations"("locationId");

-- CreateIndex
CREATE INDEX "meetings_templateId_idx" ON "meetings"("templateId");

-- CreateIndex
CREATE INDEX "mobility_applications_employeeId_idx" ON "mobility_applications"("employeeId");

-- CreateIndex
CREATE INDEX "notifications_tenantId_idx" ON "notifications"("tenantId");

-- CreateIndex
CREATE INDEX "offer_extras_tenantId_idx" ON "offer_extras"("tenantId");

-- CreateIndex
CREATE INDEX "opportunities_sourceId_idx" ON "opportunities"("sourceId");

-- CreateIndex
CREATE INDEX "opportunity_estimates_rateCardId_idx" ON "opportunity_estimates"("rateCardId");

-- CreateIndex
CREATE INDEX "ops_break_logs_ruleId_idx" ON "ops_break_logs"("ruleId");

-- CreateIndex
CREATE INDEX "ops_component_groups_parentId_idx" ON "ops_component_groups"("parentId");

-- CreateIndex
CREATE INDEX "ops_payroll_close_items_tenantId_idx" ON "ops_payroll_close_items"("tenantId");

-- CreateIndex
CREATE INDEX "ops_payroll_validations_tenantId_idx" ON "ops_payroll_validations"("tenantId");

-- CreateIndex
CREATE INDEX "ops_reason_codes_parentId_idx" ON "ops_reason_codes"("parentId");

-- CreateIndex
CREATE INDEX "ops_variance_reviews_tenantId_idx" ON "ops_variance_reviews"("tenantId");

-- CreateIndex
CREATE INDEX "optional_holiday_selections_holidayId_idx" ON "optional_holiday_selections"("holidayId");

-- CreateIndex
CREATE INDEX "org_documents_folderId_idx" ON "org_documents"("folderId");

-- CreateIndex
CREATE INDEX "pay_group_components_componentId_idx" ON "pay_group_components"("componentId");

-- CreateIndex
CREATE INDEX "payment_batch_items_salaryHoldId_idx" ON "payment_batch_items"("salaryHoldId");

-- CreateIndex
CREATE INDEX "payroll_runs_baseRunId_idx" ON "payroll_runs"("baseRunId");

-- CreateIndex
CREATE INDEX "payslip_lines_componentId_idx" ON "payslip_lines"("componentId");

-- CreateIndex
CREATE INDEX "platform_audit_logs_adminId_idx" ON "platform_audit_logs"("adminId");

-- CreateIndex
CREATE INDEX "positions_jobId_idx" ON "positions"("jobId");

-- CreateIndex
CREATE INDEX "positions_reportsToId_idx" ON "positions"("reportsToId");

-- CreateIndex
CREATE INDEX "praises_fromEmployeeId_idx" ON "praises"("fromEmployeeId");

-- CreateIndex
CREATE INDEX "praises_projectId_idx" ON "praises"("projectId");

-- CreateIndex
CREATE INDEX "project_requests_clientId_idx" ON "project_requests"("clientId");

-- CreateIndex
CREATE INDEX "project_requests_prospectId_idx" ON "project_requests"("prospectId");

-- CreateIndex
CREATE INDEX "projects_projectManagerId_idx" ON "projects"("projectManagerId");

-- CreateIndex
CREATE INDEX "projects_rateCardId_idx" ON "projects"("rateCardId");

-- CreateIndex
CREATE INDEX "pt_state_registration_locations_locationId_idx" ON "pt_state_registration_locations"("locationId");

-- CreateIndex
CREATE INDEX "requisition_intakes_tenantId_idx" ON "requisition_intakes"("tenantId");

-- CreateIndex
CREATE INDEX "requisitions_replacingEmployeeId_idx" ON "requisitions"("replacingEmployeeId");

-- CreateIndex
CREATE INDEX "retention_runs_tenantId_idx" ON "retention_runs"("tenantId");

-- CreateIndex
CREATE INDEX "salary_holds_employeeId_idx" ON "salary_holds"("employeeId");

-- CreateIndex
CREATE INDEX "salary_recommendations_employeeId_idx" ON "salary_recommendations"("employeeId");

-- CreateIndex
CREATE INDEX "salary_revisions_structureId_idx" ON "salary_revisions"("structureId");

-- CreateIndex
CREATE INDEX "salary_structure_components_componentId_idx" ON "salary_structure_components"("componentId");

-- CreateIndex
CREATE INDEX "saved_sourcing_searches_projectId_idx" ON "saved_sourcing_searches"("projectId");

-- CreateIndex
CREATE INDEX "self_service_document_requests_typeId_idx" ON "self_service_document_requests"("typeId");

-- CreateIndex
CREATE INDEX "shift_requests_shiftId_idx" ON "shift_requests"("shiftId");

-- CreateIndex
CREATE INDEX "signature_events_tenantId_idx" ON "signature_events"("tenantId");

-- CreateIndex
CREATE INDEX "skill_assessment_logs_skillId_idx" ON "skill_assessment_logs"("skillId");

-- CreateIndex
CREATE INDEX "sourcing_campaigns_channelId_idx" ON "sourcing_campaigns"("channelId");

-- CreateIndex
CREATE INDEX "succession_plans_incumbentId_idx" ON "succession_plans"("incumbentId");

-- CreateIndex
CREATE INDEX "successors_readinessId_idx" ON "successors"("readinessId");

-- CreateIndex
CREATE INDEX "survey_responses_employeeId_idx" ON "survey_responses"("employeeId");

-- CreateIndex
CREATE INDEX "tasks_parentTaskId_idx" ON "tasks"("parentTaskId");

-- CreateIndex
CREATE INDEX "tasks_phaseId_idx" ON "tasks"("phaseId");

-- CreateIndex
CREATE INDEX "tds_challans_filingId_idx" ON "tds_challans"("filingId");

-- CreateIndex
CREATE INDEX "time_entries_taskId_idx" ON "time_entries"("taskId");

-- CreateIndex
CREATE INDEX "training_programs_authorId_idx" ON "training_programs"("authorId");

-- CreateIndex
CREATE INDEX "training_programs_trainingTypeId_idx" ON "training_programs"("trainingTypeId");

-- CreateIndex
CREATE INDEX "travel_settlements_employeeId_idx" ON "travel_settlements"("employeeId");

-- CreateIndex
CREATE INDEX "trip_checklist_items_tenantId_idx" ON "trip_checklist_items"("tenantId");

-- CreateIndex
CREATE INDEX "vms_devices_locationId_idx" ON "vms_devices"("locationId");

-- CreateIndex
CREATE INDEX "vms_events_deviceId_idx" ON "vms_events"("deviceId");

-- CreateIndex
CREATE INDEX "vms_events_visitId_idx" ON "vms_events"("visitId");

-- CreateIndex
CREATE INDEX "vms_visits_hostEmployeeId_idx" ON "vms_visits"("hostEmployeeId");

-- CreateIndex
CREATE INDEX "vms_visits_locationId_idx" ON "vms_visits"("locationId");

-- CreateIndex
CREATE INDEX "vms_visits_visitorId_idx" ON "vms_visits"("visitorId");

-- CreateIndex
CREATE INDEX "wall_posts_departmentId_idx" ON "wall_posts"("departmentId");

-- CreateIndex
CREATE INDEX "workflow_events_tenantId_idx" ON "workflow_events"("tenantId");

-- CreateIndex
CREATE INDEX "workflow_requests_definitionId_idx" ON "workflow_requests"("definitionId");

-- CreateIndex
CREATE INDEX "workforce_plans_baseplanId_idx" ON "workforce_plans"("baseplanId");

