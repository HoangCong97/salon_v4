-- CreateIndex
CREATE INDEX "booking_details_booking_id_idx" ON "booking_details"("booking_id");

-- CreateIndex
CREATE INDEX "booking_details_staff_id_idx" ON "booking_details"("staff_id");

-- CreateIndex
CREATE INDEX "booking_details_service_id_idx" ON "booking_details"("service_id");

-- CreateIndex
CREATE INDEX "bookings_tenant_id_branch_id_start_time_idx" ON "bookings"("tenant_id", "branch_id", "start_time");

-- CreateIndex
CREATE INDEX "bookings_customer_id_idx" ON "bookings"("customer_id");

-- CreateIndex
CREATE INDEX "branches_tenant_id_idx" ON "branches"("tenant_id");

-- CreateIndex
CREATE INDEX "customer_points_customer_id_idx" ON "customer_points"("customer_id");

-- CreateIndex
CREATE INDEX "customer_purchased_packages_customer_id_idx" ON "customer_purchased_packages"("customer_id");

-- CreateIndex
CREATE INDEX "customer_purchased_packages_service_package_id_idx" ON "customer_purchased_packages"("service_package_id");

-- CreateIndex
CREATE INDEX "customer_reviews_booking_id_idx" ON "customer_reviews"("booking_id");

-- CreateIndex
CREATE INDEX "customer_reviews_customer_id_idx" ON "customer_reviews"("customer_id");

-- CreateIndex
CREATE INDEX "customers_tenant_id_branch_id_idx" ON "customers"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "employee_attendances_tenant_id_branch_id_work_date_idx" ON "employee_attendances"("tenant_id", "branch_id", "work_date");

-- CreateIndex
CREATE INDEX "employee_attendances_staff_id_idx" ON "employee_attendances"("staff_id");

-- CreateIndex
CREATE INDEX "employee_daily_turns_tenant_id_branch_id_work_date_idx" ON "employee_daily_turns"("tenant_id", "branch_id", "work_date");

-- CreateIndex
CREATE INDEX "employee_daily_turns_staff_id_idx" ON "employee_daily_turns"("staff_id");

-- CreateIndex
CREATE INDEX "employee_monthly_payrolls_tenant_id_salary_period_idx" ON "employee_monthly_payrolls"("tenant_id", "salary_period");

-- CreateIndex
CREATE INDEX "employee_monthly_payrolls_staff_id_idx" ON "employee_monthly_payrolls"("staff_id");

-- CreateIndex
CREATE INDEX "employee_salary_configs_staff_id_idx" ON "employee_salary_configs"("staff_id");

-- CreateIndex
CREATE INDEX "employee_shifts_tenant_id_branch_id_work_date_idx" ON "employee_shifts"("tenant_id", "branch_id", "work_date");

-- CreateIndex
CREATE INDEX "employee_shifts_staff_id_idx" ON "employee_shifts"("staff_id");

-- CreateIndex
CREATE INDEX "inventories_tenant_id_branch_id_idx" ON "inventories"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "invoice_items_invoice_id_idx" ON "invoice_items"("invoice_id");

-- CreateIndex
CREATE INDEX "invoice_items_staff_id_idx" ON "invoice_items"("staff_id");

-- CreateIndex
CREATE INDEX "invoices_tenant_id_branch_id_created_at_idx" ON "invoices"("tenant_id", "branch_id", "created_at");

-- CreateIndex
CREATE INDEX "invoices_customer_id_idx" ON "invoices"("customer_id");

-- CreateIndex
CREATE INDEX "invoices_booking_id_idx" ON "invoices"("booking_id");

-- CreateIndex
CREATE INDEX "invoices_staff_id_idx" ON "invoices"("staff_id");

-- CreateIndex
CREATE INDEX "package_usage_history_customer_id_idx" ON "package_usage_history"("customer_id");

-- CreateIndex
CREATE INDEX "package_usage_history_package_id_idx" ON "package_usage_history"("package_id");

-- CreateIndex
CREATE INDEX "role_permissions_permission_id_idx" ON "role_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "roles_tenant_id_idx" ON "roles"("tenant_id");

-- CreateIndex
CREATE INDEX "saas_invoices_tenant_id_created_at_idx" ON "saas_invoices"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "salary_advances_tenant_id_branch_id_advance_date_idx" ON "salary_advances"("tenant_id", "branch_id", "advance_date");

-- CreateIndex
CREATE INDEX "salary_advances_staff_id_idx" ON "salary_advances"("staff_id");

-- CreateIndex
CREATE INDEX "service_categories_tenant_id_idx" ON "service_categories"("tenant_id");

-- CreateIndex
CREATE INDEX "service_package_details_service_package_id_idx" ON "service_package_details"("service_package_id");

-- CreateIndex
CREATE INDEX "service_package_details_service_id_idx" ON "service_package_details"("service_id");

-- CreateIndex
CREATE INDEX "service_packages_tenant_id_idx" ON "service_packages"("tenant_id");

-- CreateIndex
CREATE INDEX "services_tenant_id_branch_id_idx" ON "services"("tenant_id", "branch_id");

-- CreateIndex
CREATE INDEX "services_category_id_idx" ON "services"("category_id");

-- CreateIndex
CREATE INDEX "user_branches_user_id_idx" ON "user_branches"("user_id");

-- CreateIndex
CREATE INDEX "user_branches_branch_id_idx" ON "user_branches"("branch_id");

-- CreateIndex
CREATE INDEX "user_settings_user_id_idx" ON "user_settings"("user_id");

-- CreateIndex
CREATE INDEX "users_tenant_id_idx" ON "users"("tenant_id");

-- CreateIndex
CREATE INDEX "users_role_id_idx" ON "users"("role_id");
