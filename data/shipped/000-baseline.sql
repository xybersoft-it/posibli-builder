-- The schema every desktop install starts from (migration 000-baseline). FROZEN: never edit this file.
-- Frozen from data/generated/baseline.sql + post-baseline.sql on 2026-12-05 (installer 1.5.2).
-- Schema changes since then go in data/schema-migrations/ (npm run desktop:check:migrations explains how).

-- CreateTable
CREATE TABLE "tenants" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "plan" TEXT NOT NULL DEFAULT 'enterprise',
    "feature_overrides" JSONB,
    "business_unit_limit" INTEGER,
    "legal_name" TEXT,
    "business_category_id" TEXT,
    "tax_id" TEXT,
    "address_line1" TEXT,
    "address_line2" TEXT,
    "city" TEXT,
    "state_province" TEXT,
    "postal_code" TEXT,
    "country" TEXT,
    "contact_name" TEXT,
    "contact_phone" TEXT,
    "contact_email" TEXT,
    "currency" TEXT,
    "timezone" TEXT,
    "logo_url" TEXT,
    "tenant_type" TEXT NOT NULL DEFAULT 'retailer',
    "latitude" REAL,
    "longitude" REAL,
    "public_profile_fields" JSONB NOT NULL DEFAULT '[]',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "tenants_business_category_id_fkey" FOREIGN KEY ("business_category_id") REFERENCES "business_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stores" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "legacy_mongo_id" TEXT,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "type" TEXT NOT NULL DEFAULT 'STORE',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "allow_sales" BOOLEAN NOT NULL DEFAULT true,
    "allow_inventory" BOOLEAN NOT NULL DEFAULT true,
    "allow_receiving" BOOLEAN NOT NULL DEFAULT true,
    "allow_purchasing" BOOLEAN NOT NULL DEFAULT true,
    "allow_transfers" BOOLEAN NOT NULL DEFAULT true,
    "description" TEXT,
    "address_line1" TEXT,
    "address_line2" TEXT,
    "city" TEXT,
    "state_province" TEXT,
    "postal_code" TEXT,
    "country" TEXT,
    "timezone" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "latitude" REAL,
    "longitude" REAL,
    "is_default_supply_location" BOOLEAN NOT NULL DEFAULT false,
    "business_unit_id" TEXT,
    "receipt_template_id" TEXT,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stores_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stores_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "stores_receipt_template_id_fkey" FOREIGN KEY ("receipt_template_id") REFERENCES "receipt_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "storage_locations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "parent_location_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'STORAGE',
    "barcode" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_pickable" BOOLEAN NOT NULL DEFAULT true,
    "is_receivable" BOOLEAN NOT NULL DEFAULT false,
    "sequence_order" INTEGER NOT NULL DEFAULT 0,
    "capacity" DECIMAL,
    "weight_capacity" DECIMAL,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "storage_locations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "storage_locations_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "storage_locations_parent_location_id_fkey" FOREIGN KEY ("parent_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "business_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "business_units" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT,
    "business_category_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "description" TEXT,
    "created_by" TEXT,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "business_units_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "business_units_business_category_id_fkey" FOREIGN KEY ("business_category_id") REFERENCES "business_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT,
    "email" TEXT NOT NULL,
    "password_hash" TEXT,
    "display_name" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "staff_memberships" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "staff_memberships_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "permissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "permission_key" TEXT NOT NULL,
    "module" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "is_sensitive" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "display_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "roles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT,
    "tenant_id" TEXT,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "role_type" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_protected" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "roles_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "role_permissions" (
    "role_id" TEXT NOT NULL,
    "permission_id" TEXT NOT NULL,
    "data_scope" TEXT NOT NULL DEFAULT 'all',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("role_id", "permission_id"),
    CONSTRAINT "role_permissions_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "role_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "staff_role_assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "staff_membership_id" TEXT NOT NULL,
    "role_id" TEXT NOT NULL,
    "assigned_by" TEXT,
    "assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "staff_role_assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_role_assignments_staff_membership_id_fkey" FOREIGN KEY ("staff_membership_id") REFERENCES "staff_memberships" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_role_assignments_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_role_assignments_assigned_by_fkey" FOREIGN KEY ("assigned_by") REFERENCES "users" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "staff_store_assignments" (
    "staff_membership_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,

    PRIMARY KEY ("staff_membership_id", "store_id"),
    CONSTRAINT "staff_store_assignments_staff_membership_id_fkey" FOREIGN KEY ("staff_membership_id") REFERENCES "staff_memberships" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "staff_store_assignments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "external_entity_mappings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "local_entity_id" TEXT NOT NULL,
    "external_entity_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "external_entity_mappings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "outbox_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT,
    "aggregate_type" TEXT NOT NULL,
    "aggregate_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "available_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" DATETIME,
    "last_error" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "outbox_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "migration_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "migration_name" TEXT NOT NULL,
    "tenant_id" TEXT,
    "status" TEXT NOT NULL,
    "started_at" DATETIME NOT NULL,
    "completed_at" DATETIME,
    "processed_count" INTEGER NOT NULL DEFAULT 0,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,
    "error_summary" JSONB,
    CONSTRAINT "migration_runs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_balances" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "quantity_in_transit" DECIMAL NOT NULL DEFAULT 0,
    "quantity_reserved" DECIMAL NOT NULL DEFAULT 0,
    "quantity_blocked" DECIMAL NOT NULL DEFAULT 0,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stock_balances_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_balances_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "quarantine_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "reason" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "source_line_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_by" TEXT,
    "resolved_at" DATETIME,
    "resolution_notes" TEXT,
    CONSTRAINT "quarantine_records_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quarantine_records_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "putaway_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "task_number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "started_by" TEXT,
    "started_at" DATETIME,
    "completed_by" TEXT,
    "completed_at" DATETIME,
    "cancelled_by" TEXT,
    "cancelled_at" DATETIME,
    "cancellation_reason" TEXT,
    CONSTRAINT "putaway_tasks_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "putaway_tasks_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "putaway_task_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "task_id" TEXT NOT NULL,
    "purchase_receipt_item_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "quantity" DECIMAL NOT NULL,
    "expiry_date" DATETIME,
    "from_location_id" TEXT,
    "to_location_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "completed_by" TEXT,
    "completed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "putaway_task_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "putaway_task_lines_task_id_fkey" FOREIGN KEY ("task_id") REFERENCES "putaway_tasks" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "putaway_task_lines_from_location_id_fkey" FOREIGN KEY ("from_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "putaway_task_lines_to_location_id_fkey" FOREIGN KEY ("to_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "item_location_assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "storage_location_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "expiry_date" DATETIME,
    "last_quantity" DECIMAL NOT NULL,
    "last_assigned_by" TEXT NOT NULL,
    "last_assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "item_location_assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "item_location_assignments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "item_location_assignments_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "transaction_type" TEXT NOT NULL,
    "quantity_before" DECIMAL NOT NULL,
    "variance_quantity" DECIMAL NOT NULL,
    "quantity_after" DECIMAL NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "source_number" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "sync_status" TEXT NOT NULL,
    "sync_error" TEXT,
    "created_at" DATETIME NOT NULL,
    "occurred_at" DATETIME NOT NULL,
    "unit_cost" DECIMAL,
    "total_cost_impact" DECIMAL,
    "reason_code" TEXT,
    "reason_name" TEXT,
    "notes" TEXT,
    "disposition" TEXT,
    "movement_class" TEXT,
    "movement_group" TEXT,
    "item_name_snapshot" TEXT,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "category_id_snapshot" TEXT,
    "category_name_snapshot" TEXT,
    "supplier_id" TEXT,
    "supplier_name_snapshot" TEXT,
    "reversal_of_source_id" TEXT,
    CONSTRAINT "inventory_transactions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "inventory_transactions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "fulfillments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "fulfillment_number" TEXT NOT NULL,
    "source_type" TEXT NOT NULL DEFAULT 'SALES_ORDER',
    "sales_order_id" TEXT,
    "transfer_order_id" TEXT,
    "customer_id" TEXT,
    "customer_name_snapshot" TEXT,
    "warehouse_store_id" TEXT NOT NULL,
    "fulfillment_method" TEXT NOT NULL,
    "requested_date" DATETIME,
    "promised_date" DATETIME,
    "assigned_staff_id" TEXT,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "picked_at" DATETIME,
    "picked_by" TEXT,
    "packed_at" DATETIME,
    "packed_by" TEXT,
    "dispatched_at" DATETIME,
    "dispatched_by" TEXT,
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "dispatch_method_detail" TEXT,
    "dispatch_tracking_ref" TEXT,
    "dispatch_idempotency_key" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 1,
    CONSTRAINT "fulfillments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fulfillments_warehouse_store_id_fkey" FOREIGN KEY ("warehouse_store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fulfillments_transfer_order_id_fkey" FOREIGN KEY ("transfer_order_id") REFERENCES "transfer_orders" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "fulfillment_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "fulfillment_id" TEXT NOT NULL,
    "sales_order_line_index" INTEGER,
    "transfer_order_item_id" TEXT,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "sku_snapshot" TEXT,
    "item_name_snapshot" TEXT NOT NULL,
    "unit_of_measure" TEXT NOT NULL DEFAULT 'EA',
    "pieces_per_unit" INTEGER,
    "ordered_quantity" DECIMAL NOT NULL,
    "requested_quantity" DECIMAL NOT NULL,
    "allocated_quantity" DECIMAL NOT NULL DEFAULT 0,
    "picked_quantity" DECIMAL NOT NULL DEFAULT 0,
    "packed_quantity" DECIMAL NOT NULL DEFAULT 0,
    "dispatched_quantity" DECIMAL NOT NULL DEFAULT 0,
    "cancelled_quantity" DECIMAL NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'STOCK',
    "source_warehouse_store_id" TEXT,
    "storage_location_id" TEXT,
    "linked_job_order_id" TEXT,
    "linked_requisition_id" TEXT,
    "linked_purchase_order_id" TEXT,
    "linked_transfer_order_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "fulfillment_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fulfillment_lines_fulfillment_id_fkey" FOREIGN KEY ("fulfillment_id") REFERENCES "fulfillments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fulfillment_lines_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_reservations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "storage_location_id" TEXT,
    "quantity" DECIMAL NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "source_line_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "reserved_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "released_at" DATETIME,
    "consumed_at" DATETIME,
    "expires_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    CONSTRAINT "inventory_reservations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "inventory_reservations_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "inventory_reservations_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "fulfillment_packages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "fulfillment_id" TEXT NOT NULL,
    "package_number" TEXT NOT NULL,
    "sequence_number" INTEGER NOT NULL,
    "total_packages" INTEGER,
    "package_type" TEXT NOT NULL DEFAULT 'BOX',
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "storage_location_id" TEXT,
    "weight" DECIMAL,
    "weight_unit" TEXT,
    "length" DECIMAL,
    "width" DECIMAL,
    "height" DECIMAL,
    "dimension_unit" TEXT,
    "barcode_value" TEXT NOT NULL,
    "label_version" INTEGER NOT NULL DEFAULT 1,
    "label_print_count" INTEGER NOT NULL DEFAULT 0,
    "label_generated_at" DATETIME,
    "label_print_requested_at" DATETIME,
    "label_reprinted_at" DATETIME,
    "packed_by" TEXT,
    "packed_at" DATETIME,
    "labeled_at" DATETIME,
    "staged_at" DATETIME,
    "dispatched_at" DATETIME,
    "voided_at" DATETIME,
    "voided_by" TEXT,
    "void_reason" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "fulfillment_packages_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fulfillment_packages_fulfillment_id_fkey" FOREIGN KEY ("fulfillment_id") REFERENCES "fulfillments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "fulfillment_packages_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "fulfillment_package_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "package_id" TEXT NOT NULL,
    "fulfillment_line_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "sku_snapshot" TEXT,
    "item_name_snapshot" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unit_of_measure" TEXT NOT NULL DEFAULT 'EA',
    "lot_id" TEXT,
    "serial_numbers" JSONB NOT NULL DEFAULT '[]',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "fulfillment_package_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "fulfillment_package_items_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "fulfillment_packages" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_valuation_snapshots" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "snapshot_date" DATETIME NOT NULL,
    "total_quantity" DECIMAL NOT NULL,
    "inventory_cost_value" DECIMAL NOT NULL,
    "potential_sales_value" DECIMAL NOT NULL,
    "potential_gross_profit" DECIMAL NOT NULL,
    "missing_cost_count" INTEGER NOT NULL,
    "negative_stock_count" INTEGER NOT NULL,
    "out_of_stock_count" INTEGER NOT NULL,
    "low_stock_count" INTEGER NOT NULL DEFAULT 0,
    "generated_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "inventory_valuation_snapshots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "inventory_valuation_snapshots_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_valuation_snapshot_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "snapshot_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "category_id" TEXT,
    "quantity_on_hand" DECIMAL NOT NULL,
    "average_unit_cost" DECIMAL,
    "selling_price" DECIMAL,
    "inventory_cost_value" DECIMAL,
    "potential_sales_value" DECIMAL,
    "potential_gross_profit" DECIMAL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "category_name_snapshot" TEXT,
    CONSTRAINT "inventory_valuation_snapshot_items_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "inventory_valuation_snapshots" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "forecast_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "run_date" DATETIME NOT NULL,
    "horizon_start" DATETIME NOT NULL,
    "horizon_end" DATETIME NOT NULL,
    "horizon_days" INTEGER NOT NULL,
    "history_days" INTEGER NOT NULL,
    "item_count" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "forecast_qty" DECIMAL NOT NULL,
    "actual_qty" DECIMAL,
    "abs_error_qty" DECIMAL,
    "wape" DECIMAL,
    "bias" DECIMAL,
    "generated_at" DATETIME NOT NULL,
    "scored_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "forecast_runs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "forecast_run_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "run_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "model_type" TEXT NOT NULL,
    "confidence" TEXT NOT NULL,
    "daily_forecast" JSONB NOT NULL,
    "forecast_qty" DECIMAL NOT NULL,
    "actual_qty" DECIMAL,
    "abs_error_qty" DECIMAL,
    CONSTRAINT "forecast_run_items_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "forecast_runs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_counts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "count_number" TEXT NOT NULL,
    "count_type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "category_ids" JSONB NOT NULL DEFAULT '[]',
    "selected_item_ids" JSONB NOT NULL DEFAULT '[]',
    "selected_variant_ids" JSONB NOT NULL DEFAULT '[]',
    "partial_filter" JSONB,
    "blind_count" BOOLEAN NOT NULL DEFAULT false,
    "item_count" INTEGER NOT NULL DEFAULT 0,
    "counted_item_count" INTEGER NOT NULL DEFAULT 0,
    "total_expected_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_counted_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_variance_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_variance_cost" REAL NOT NULL DEFAULT 0,
    "started_at" DATETIME,
    "submitted_at" DATETIME,
    "reviewed_at" DATETIME,
    "approved_at" DATETIME,
    "posted_at" DATETIME,
    "cancelled_at" DATETIME,
    "started_by" TEXT,
    "submitted_by" TEXT,
    "reviewed_by" TEXT,
    "approved_by" TEXT,
    "posted_by" TEXT,
    "cancelled_by" TEXT,
    "reviewer_notes" TEXT,
    "rejection_reason" TEXT,
    "cancellation_reason" TEXT,
    "posting_token" TEXT,
    "post_errors" JSONB,
    "sync_status" TEXT NOT NULL DEFAULT 'not_required',
    "sync_error" TEXT,
    "share_token" TEXT,
    "share_token_created_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "inventory_counts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "inventory_counts_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "inventory_count_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "inventory_count_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "category_id_snapshot" TEXT,
    "category_name_snapshot" TEXT,
    "expected_quantity" DECIMAL NOT NULL,
    "counted_quantity" DECIMAL,
    "variance_quantity" DECIMAL NOT NULL DEFAULT 0,
    "unit_cost_snapshot" REAL NOT NULL DEFAULT 0,
    "variance_cost" REAL NOT NULL DEFAULT 0,
    "counted_by" TEXT,
    "counted_at" DATETIME,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "inventory_count_items_inventory_count_id_fkey" FOREIGN KEY ("inventory_count_id") REFERENCES "inventory_counts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_adjustments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "adjustment_number" TEXT NOT NULL,
    "adjustment_type" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "adjustment_date" DATETIME NOT NULL,
    "title" TEXT,
    "description" TEXT,
    "reference_number" TEXT,
    "item_count" INTEGER NOT NULL DEFAULT 0,
    "total_increase_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_decrease_quantity" DECIMAL NOT NULL DEFAULT 0,
    "net_quantity_change" DECIMAL NOT NULL DEFAULT 0,
    "total_increase_cost" REAL NOT NULL DEFAULT 0,
    "total_decrease_cost" REAL NOT NULL DEFAULT 0,
    "net_cost_impact" REAL NOT NULL DEFAULT 0,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "submitted_at" DATETIME,
    "approved_at" DATETIME,
    "rejected_at" DATETIME,
    "posted_at" DATETIME,
    "cancelled_at" DATETIME,
    "reversed_at" DATETIME,
    "submitted_by" TEXT,
    "approved_by" TEXT,
    "rejected_by" TEXT,
    "posted_by" TEXT,
    "cancelled_by" TEXT,
    "reversed_by" TEXT,
    "approval_notes" TEXT,
    "rejection_reason" TEXT,
    "cancellation_reason" TEXT,
    "reversal_reason" TEXT,
    "reversal_adjustment_id" TEXT,
    "reversed_adjustment_id" TEXT,
    "posting_token" TEXT,
    "post_errors" JSONB,
    "sync_status" TEXT NOT NULL DEFAULT 'not_required',
    "sync_error" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stock_adjustments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_adjustments_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_adjustment_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "stock_adjustment_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "adjustment_reason_id" TEXT NOT NULL,
    "reason_name_snapshot" TEXT,
    "reason_code_snapshot" TEXT,
    "disposition_snapshot" TEXT,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "category_name_snapshot" TEXT,
    "direction" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "signed_quantity_change" DECIMAL NOT NULL,
    "quantity_before" DECIMAL,
    "quantity_after" DECIMAL,
    "unit_cost_snapshot" REAL NOT NULL DEFAULT 0,
    "cost_impact" REAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "inventory_transaction_id" TEXT,
    "sync_status" TEXT NOT NULL DEFAULT 'not_required',
    "sync_error" TEXT,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stock_adjustment_items_stock_adjustment_id_fkey" FOREIGN KEY ("stock_adjustment_id") REFERENCES "stock_adjustments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "stock_adjustment_items_adjustment_reason_id_fkey" FOREIGN KEY ("adjustment_reason_id") REFERENCES "stock_adjustment_reasons" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "stock_adjustment_reasons" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "direction" TEXT NOT NULL,
    "description" TEXT,
    "requires_notes" BOOLEAN NOT NULL DEFAULT false,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "disposition" TEXT NOT NULL DEFAULT 'correction',
    "active" BOOLEAN NOT NULL DEFAULT true,
    "is_system_reason" BOOLEAN NOT NULL DEFAULT false,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "stock_adjustment_reasons_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sales" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "created_at" DATETIME NOT NULL,
    "subtotal_cents" INTEGER NOT NULL,
    "discount_cents" INTEGER,
    "total_cents" INTEGER NOT NULL,
    "payment_method" TEXT NOT NULL,
    "tendered_cents" INTEGER,
    "change_cents" INTEGER,
    "customer_id" TEXT,
    "customer_name" TEXT,
    "refunded_at" DATETIME,
    "refund_reason" TEXT,
    "refunded_total_cents" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT,
    "loyverse_receipt_id" TEXT,
    "loyverse_receipt_number" TEXT,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "sales_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sales_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sale_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "price_cents" INTEGER NOT NULL,
    "qty" INTEGER NOT NULL,
    "line_total_cents" INTEGER NOT NULL,
    "refunded_qty" INTEGER NOT NULL DEFAULT 0,
    "pieces_per_unit" INTEGER,
    CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "sale_refunds" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "at" DATETIME NOT NULL,
    "reason" TEXT,
    "actor_id" TEXT,
    "actor_name" TEXT,
    "lines" JSONB NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "loyverse_refund_id" TEXT,
    "loyverse_receipt_number" TEXT,
    CONSTRAINT "sale_refunds_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "sale_refunds_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "customers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT,
    "gender" TEXT,
    "birthday" TEXT,
    "address" TEXT,
    "image_url" TEXT,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "customers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "customers_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "discounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "value" REAL NOT NULL,
    "scope" TEXT NOT NULL,
    "category_id" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL,
    CONSTRAINT "discounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "receipts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "legacy_mongo_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "receipt_number" TEXT,
    "order_id" TEXT,
    "note" TEXT,
    "order_type" TEXT,
    "receipt_type" TEXT,
    "total_amount" REAL,
    "total_discount" REAL,
    "total_tax" REAL,
    "created_at" TEXT NOT NULL,
    "local_created_at" DATETIME NOT NULL,
    "line_items" JSONB,
    "payments" JSONB,
    "terminal_id" TEXT,
    "terminal_name" TEXT,
    "customer_id" TEXT,
    "customer_name" TEXT,
    CONSTRAINT "receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "receipts_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "variant_costs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "cost" REAL NOT NULL DEFAULT 0,
    "category" TEXT,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "variant_costs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_number" TEXT NOT NULL,
    "source_store_id" TEXT NOT NULL,
    "destination_store_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "transfer_date" DATETIME NOT NULL,
    "expected_arrival_date" DATETIME,
    "external_reference" TEXT,
    "item_count" INTEGER NOT NULL DEFAULT 0,
    "total_requested_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_dispatched_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_received_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_cancelled_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_in_transit_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_discrepancy_quantity" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "internal_notes" TEXT,
    "submitted_at" DATETIME,
    "approved_at" DATETIME,
    "first_dispatched_at" DATETIME,
    "fully_dispatched_at" DATETIME,
    "first_received_at" DATETIME,
    "fully_received_at" DATETIME,
    "cancelled_at" DATETIME,
    "closed_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "submitted_by" TEXT,
    "approved_by" TEXT,
    "rejected_by" TEXT,
    "cancelled_by" TEXT,
    "closed_by" TEXT,
    "rejection_reason" TEXT,
    "cancellation_reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "transfer_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_orders_source_store_id_fkey" FOREIGN KEY ("source_store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_orders_destination_store_id_fkey" FOREIGN KEY ("destination_store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_order_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_order_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "requested_quantity" DECIMAL NOT NULL DEFAULT 0,
    "dispatched_quantity" DECIMAL NOT NULL DEFAULT 0,
    "received_quantity" DECIMAL NOT NULL DEFAULT 0,
    "cancelled_quantity" DECIMAL NOT NULL DEFAULT 0,
    "shortage_quantity" DECIMAL NOT NULL DEFAULT 0,
    "excess_quantity" DECIMAL NOT NULL DEFAULT 0,
    "damaged_quantity" DECIMAL NOT NULL DEFAULT 0,
    "unit_cost_snapshot" DECIMAL,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "transfer_order_items_transfer_order_id_fkey" FOREIGN KEY ("transfer_order_id") REFERENCES "transfer_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_dispatches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_order_id" TEXT NOT NULL,
    "dispatch_number" TEXT NOT NULL,
    "source_store_id" TEXT NOT NULL,
    "destination_store_id" TEXT NOT NULL,
    "dispatched_at" DATETIME NOT NULL,
    "dispatched_by" TEXT NOT NULL,
    "total_dispatched_quantity" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transfer_dispatches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_dispatches_transfer_order_id_fkey" FOREIGN KEY ("transfer_order_id") REFERENCES "transfer_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_dispatch_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_dispatch_id" TEXT NOT NULL,
    "transfer_order_item_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "dispatched_quantity" DECIMAL NOT NULL,
    "source_quantity_before" DECIMAL NOT NULL,
    "source_quantity_after" DECIMAL NOT NULL,
    "unit_cost_snapshot" DECIMAL,
    "inventory_transaction_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transfer_dispatch_items_transfer_dispatch_id_fkey" FOREIGN KEY ("transfer_dispatch_id") REFERENCES "transfer_dispatches" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_dispatch_items_transfer_order_item_id_fkey" FOREIGN KEY ("transfer_order_item_id") REFERENCES "transfer_order_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_receipts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_order_id" TEXT NOT NULL,
    "receipt_number" TEXT NOT NULL,
    "source_store_id" TEXT NOT NULL,
    "destination_store_id" TEXT NOT NULL,
    "received_at" DATETIME NOT NULL,
    "received_by" TEXT NOT NULL,
    "total_received_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_shortage_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_excess_quantity" DECIMAL NOT NULL DEFAULT 0,
    "total_damaged_quantity" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transfer_receipts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_receipts_transfer_order_id_fkey" FOREIGN KEY ("transfer_order_id") REFERENCES "transfer_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_receipt_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_receipt_id" TEXT NOT NULL,
    "transfer_order_item_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "expected_in_transit_quantity" DECIMAL NOT NULL,
    "received_quantity" DECIMAL NOT NULL DEFAULT 0,
    "shortage_quantity" DECIMAL NOT NULL DEFAULT 0,
    "excess_quantity" DECIMAL NOT NULL DEFAULT 0,
    "damaged_quantity" DECIMAL NOT NULL DEFAULT 0,
    "destination_quantity_before" DECIMAL NOT NULL,
    "destination_quantity_after" DECIMAL NOT NULL,
    "unit_cost_snapshot" DECIMAL,
    "inventory_transaction_id" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "transfer_receipt_items_transfer_receipt_id_fkey" FOREIGN KEY ("transfer_receipt_id") REFERENCES "transfer_receipts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_receipt_items_transfer_order_item_id_fkey" FOREIGN KEY ("transfer_order_item_id") REFERENCES "transfer_order_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_discrepancies" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "transfer_order_id" TEXT NOT NULL,
    "transfer_receipt_item_id" TEXT,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "discrepancy_type" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "reason" TEXT,
    "notes" TEXT,
    "unit_cost_snapshot" DECIMAL,
    "cost_impact" DECIMAL,
    "inventory_transaction_id" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolved_at" DATETIME,
    "resolved_by" TEXT,
    "resolution_notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "transfer_discrepancies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_discrepancies_transfer_order_id_fkey" FOREIGN KEY ("transfer_order_id") REFERENCES "transfer_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "transfer_discrepancies_transfer_receipt_item_id_fkey" FOREIGN KEY ("transfer_receipt_item_id") REFERENCES "transfer_receipt_items" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "transfer_number_counters" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "ymd" TEXT NOT NULL,
    "prefix" TEXT NOT NULL,
    "seq" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "transfer_number_counters_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_orders" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_number" TEXT NOT NULL,
    "customer_id" TEXT,
    "customer_name_snapshot" TEXT,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "job_type_id" TEXT,
    "store_id" TEXT NOT NULL,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "status" TEXT NOT NULL DEFAULT 'draft',
    "requested_date" DATETIME,
    "planned_start_date" DATETIME,
    "target_completion_date" DATETIME,
    "actual_start_date" DATETIME,
    "actual_completion_date" DATETIME,
    "estimated_revenue" DECIMAL NOT NULL DEFAULT 0,
    "actual_revenue" DECIMAL NOT NULL DEFAULT 0,
    "customer_instructions" TEXT,
    "internal_notes" TEXT,
    "estimated_material_cost" DECIMAL NOT NULL DEFAULT 0,
    "estimated_labor_cost" DECIMAL NOT NULL DEFAULT 0,
    "estimated_operating_cost" DECIMAL NOT NULL DEFAULT 0,
    "estimated_overhead" DECIMAL NOT NULL DEFAULT 0,
    "actual_material_cost" DECIMAL,
    "actual_labor_cost" DECIMAL,
    "actual_operating_cost" DECIMAL,
    "actual_overhead" DECIMAL,
    "actual_total_cost" DECIMAL,
    "actual_profit" DECIMAL,
    "profit_margin" DECIMAL,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "completed_by" TEXT,
    "closed_by" TEXT,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "hold_reason" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_orders_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_orders_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_orders_job_type_id_fkey" FOREIGN KEY ("job_type_id") REFERENCES "job_order_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_types" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system_default" BOOLEAN NOT NULL DEFAULT false,
    "business_unit_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_types_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_types_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_of_measure" TEXT,
    "selling_price" DECIMAL,
    "assigned_staff_id" TEXT,
    "assigned_staff_name_snapshot" TEXT,
    "estimated_duration_minutes" INTEGER,
    "actual_duration_minutes" INTEGER,
    "started_at" DATETIME,
    "is_custom" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "completion_notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_tasks_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "staff_name_snapshot" TEXT,
    "role" TEXT,
    "assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "assigned_by" TEXT NOT NULL,
    CONSTRAINT "job_order_assignments_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_materials" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "store_id" TEXT NOT NULL,
    "unit_of_measure" TEXT,
    "planned_quantity" DECIMAL NOT NULL DEFAULT 0,
    "reserved_quantity" DECIMAL NOT NULL DEFAULT 0,
    "issued_quantity" DECIMAL NOT NULL DEFAULT 0,
    "returned_quantity" DECIMAL NOT NULL DEFAULT 0,
    "wasted_quantity" DECIMAL NOT NULL DEFAULT 0,
    "net_consumed_quantity" DECIMAL NOT NULL DEFAULT 0,
    "pending_return_quantity" DECIMAL NOT NULL DEFAULT 0,
    "unit_cost_snapshot" DECIMAL,
    "total_material_cost" DECIMAL NOT NULL DEFAULT 0,
    "batch_lot_serial" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_materials_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_material_return_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "job_order_material_id" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "requested_by" TEXT NOT NULL,
    "requested_by_name" TEXT,
    "notes" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "received_quantity" DECIMAL,
    "damaged_quantity" DECIMAL,
    "resolved_by" TEXT,
    "resolved_by_name" TEXT,
    "resolved_at" DATETIME,
    "resolution_notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_material_return_requests_job_order_material_id_fkey" FOREIGN KEY ("job_order_material_id") REFERENCES "job_order_materials" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_material_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_material_id" TEXT NOT NULL,
    "transaction_type" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unit_cost_snapshot" DECIMAL,
    "total_cost" DECIMAL,
    "inventory_transaction_id" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "reason" TEXT,
    "notes" TEXT,
    "storage_location_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_material_transactions_job_order_material_id_fkey" FOREIGN KEY ("job_order_material_id") REFERENCES "job_order_materials" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_material_transactions_storage_location_id_fkey" FOREIGN KEY ("storage_location_id") REFERENCES "storage_locations" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_labor_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "job_order_task_id" TEXT,
    "staff_id" TEXT NOT NULL,
    "staff_name_snapshot" TEXT,
    "work_date" DATETIME NOT NULL,
    "start_time" DATETIME NOT NULL,
    "end_time" DATETIME NOT NULL,
    "break_minutes" INTEGER NOT NULL DEFAULT 0,
    "regular_hours" DECIMAL NOT NULL DEFAULT 0,
    "overtime_hours" DECIMAL NOT NULL DEFAULT 0,
    "regular_rate_snapshot" DECIMAL NOT NULL,
    "overtime_rate_snapshot" DECIMAL NOT NULL,
    "labor_cost" DECIMAL NOT NULL,
    "description" TEXT,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_labor_entries_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_labor_entries_job_order_task_id_fkey" FOREIGN KEY ("job_order_task_id") REFERENCES "job_order_tasks" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_cost_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "job_order_task_id" TEXT,
    "category_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_cost" DECIMAL NOT NULL,
    "total_cost" DECIMAL NOT NULL,
    "is_overhead" BOOLEAN NOT NULL DEFAULT false,
    "payee" TEXT,
    "transaction_date" DATETIME NOT NULL,
    "reference_number" TEXT,
    "attachment_id" TEXT,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_cost_entries_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_cost_entries_job_order_task_id_fkey" FOREIGN KEY ("job_order_task_id") REFERENCES "job_order_tasks" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "job_order_cost_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "job_order_cost_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_cost_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_system_default" BOOLEAN NOT NULL DEFAULT false,
    "business_unit_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_cost_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_cost_categories_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "labor_rates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "staff_id" TEXT,
    "regular_rate" DECIMAL NOT NULL,
    "overtime_multiplier" DECIMAL NOT NULL DEFAULT 1.5,
    "effective_from" DATETIME NOT NULL,
    "effective_to" DATETIME,
    "business_unit_id" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "labor_rates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "labor_rates_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_status_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_status_history_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_profitability_snapshots" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "snapshot_reason" TEXT NOT NULL,
    "estimated_revenue" DECIMAL NOT NULL,
    "actual_revenue" DECIMAL NOT NULL,
    "estimated_material_cost" DECIMAL NOT NULL,
    "estimated_labor_cost" DECIMAL NOT NULL,
    "estimated_operating_cost" DECIMAL NOT NULL,
    "estimated_overhead" DECIMAL NOT NULL,
    "estimated_total_cost" DECIMAL NOT NULL,
    "estimated_profit" DECIMAL NOT NULL,
    "estimated_margin" DECIMAL,
    "actual_material_cost" DECIMAL NOT NULL,
    "actual_labor_cost" DECIMAL NOT NULL,
    "actual_operating_cost" DECIMAL NOT NULL,
    "actual_overhead" DECIMAL NOT NULL,
    "actual_total_cost" DECIMAL NOT NULL,
    "actual_profit" DECIMAL NOT NULL,
    "actual_margin" DECIMAL,
    "revenue_variance" DECIMAL NOT NULL,
    "material_cost_variance" DECIMAL NOT NULL,
    "labor_cost_variance" DECIMAL NOT NULL,
    "operating_cost_variance" DECIMAL NOT NULL,
    "total_cost_variance" DECIMAL NOT NULL,
    "profit_variance" DECIMAL NOT NULL,
    "overhead_method" TEXT,
    "overhead_rate" DECIMAL,
    "overhead_base" TEXT,
    "correction_reason" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_profitability_snapshots_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_completions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "completed_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_completions_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_attachments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "storage_path" TEXT NOT NULL,
    "uploaded_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_attachments_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "total_amount" DECIMAL NOT NULL,
    "amount_paid" DECIMAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'unpaid',
    "notes" TEXT,
    "generated_by" TEXT NOT NULL,
    "generated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_invoices_job_order_id_fkey" FOREIGN KEY ("job_order_id") REFERENCES "job_orders" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "job_order_id" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "payment_method" TEXT NOT NULL,
    "tendered_amount" DECIMAL,
    "change_amount" DECIMAL,
    "terminal_id" TEXT,
    "terminal_name" TEXT,
    "received_by" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "notes" TEXT,
    "receipt_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "job_order_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "job_order_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "job_type_id" TEXT,
    "default_priority" TEXT NOT NULL DEFAULT 'normal',
    "estimated_labor_cost" DECIMAL NOT NULL DEFAULT 0,
    "estimated_operating_cost" DECIMAL NOT NULL DEFAULT 0,
    "estimated_overhead" DECIMAL NOT NULL DEFAULT 0,
    "customer_instructions" TEXT,
    "internal_notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "business_unit_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_templates_job_type_id_fkey" FOREIGN KEY ("job_type_id") REFERENCES "job_order_types" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "job_order_templates_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_template_tasks" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_of_measure" TEXT,
    "selling_price" DECIMAL,
    "estimated_duration_minutes" INTEGER,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_template_tasks_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "job_order_templates" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_template_materials" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT NOT NULL,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "barcode_snapshot" TEXT,
    "unit_of_measure" TEXT,
    "planned_quantity" DECIMAL NOT NULL DEFAULT 0,
    "batch_lot_serial" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_template_materials_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "job_order_templates" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "job_order_template_cost_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "template_id" TEXT NOT NULL,
    "category_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_cost" DECIMAL NOT NULL,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "job_order_template_cost_entries_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "job_order_templates" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "job_order_template_cost_entries_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "job_order_cost_categories" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_campaigns" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "campaign_type" TEXT NOT NULL DEFAULT 'purchase_frequency',
    "birthday_reward_type" TEXT,
    "birthday_bonus_points" INTEGER,
    "birthday_discount_type" TEXT,
    "birthday_discount_value_cents" INTEGER,
    "birthday_discount_percent" INTEGER,
    "birthday_window_days" INTEGER NOT NULL DEFAULT 7,
    "birthday_voucher_valid_days" INTEGER NOT NULL DEFAULT 14,
    "recurrence" TEXT NOT NULL DEFAULT 'one_time',
    "recurrence_config" JSONB,
    "template_id" TEXT,
    "is_template" BOOLEAN NOT NULL DEFAULT false,
    "start_at" DATETIME NOT NULL,
    "end_at" DATETIME NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "all_locations" BOOLEAN NOT NULL DEFAULT true,
    "number_of_winners" INTEGER NOT NULL DEFAULT 1,
    "purchase_points_enabled" BOOLEAN NOT NULL DEFAULT true,
    "amount_required_per_point_cents" INTEGER NOT NULL DEFAULT 100,
    "frequency_points_enabled" BOOLEAN NOT NULL DEFAULT true,
    "daily_minimum_cents" INTEGER NOT NULL DEFAULT 5000,
    "frequency_points_per_day" INTEGER NOT NULL DEFAULT 20,
    "max_frequency_bonuses_per_day" INTEGER NOT NULL DEFAULT 1,
    "redemption_enabled" BOOLEAN NOT NULL DEFAULT false,
    "points_per_currency_unit" INTEGER,
    "min_redeemable_points" INTEGER,
    "max_redemption_per_sale_cents" INTEGER,
    "max_redemption_percent" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "ended_at" DATETIME,
    "rewarded_at" DATETIME,
    "finalized_at" DATETIME,
    "cancelled_at" DATETIME,
    "tie_breaker_rule" TEXT NOT NULL DEFAULT 'score,qualifying_days,net_eligible,score_reached_at',
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "loyalty_campaigns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "loyalty_campaigns_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_campaign_locations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    CONSTRAINT "loyalty_campaign_locations_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "loyalty_campaign_locations_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_winner_positions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "reward_title" TEXT NOT NULL,
    "reward_description" TEXT,
    "reward_value_cents" INTEGER,
    "reward_type" TEXT,
    CONSTRAINT "loyalty_winner_positions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_ledger_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "sale_id" TEXT,
    "refund_id" TEXT,
    "location_id" TEXT,
    "staff_id" TEXT,
    "entry_type" TEXT NOT NULL,
    "eligible_amount_cents" INTEGER NOT NULL DEFAULT 0,
    "purchase_points_delta" INTEGER NOT NULL DEFAULT 0,
    "frequency_points_delta" INTEGER NOT NULL DEFAULT 0,
    "redeemable_points_delta" INTEGER NOT NULL DEFAULT 0,
    "transaction_at" DATETIME NOT NULL,
    "business_date" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "reason" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loyalty_ledger_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "loyalty_ledger_entries_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_daily_progress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "business_date" TEXT NOT NULL,
    "net_eligible_amount_cents" INTEGER NOT NULL DEFAULT 0,
    "frequency_bonuses_awarded" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "loyalty_daily_progress_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_customer_balances" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "net_eligible_amount_cents" INTEGER NOT NULL DEFAULT 0,
    "purchase_points" INTEGER NOT NULL DEFAULT 0,
    "qualifying_days" INTEGER NOT NULL DEFAULT 0,
    "frequency_points" INTEGER NOT NULL DEFAULT 0,
    "campaign_score" INTEGER NOT NULL DEFAULT 0,
    "redeemable_points" INTEGER NOT NULL DEFAULT 0,
    "eligible_purchase_count" INTEGER NOT NULL DEFAULT 0,
    "last_qualifying_activity_at" DATETIME,
    "score_reached_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "loyalty_customer_balances_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_rewards" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "position" INTEGER NOT NULL,
    "customer_id" TEXT NOT NULL,
    "reward_title" TEXT NOT NULL,
    "reward_description" TEXT,
    "reward_value_cents" INTEGER,
    "reward_type" TEXT,
    "issued" BOOLEAN NOT NULL DEFAULT false,
    "issued_at" DATETIME,
    "issued_by" TEXT,
    "claim_reference" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "loyalty_rewards_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_redemptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "points_redeemed" INTEGER NOT NULL,
    "discount_amount_cents" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "restored_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loyalty_redemptions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_leaderboard_snapshots" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "campaign_id" TEXT NOT NULL,
    "tie_breaker_rule" TEXT NOT NULL,
    "generated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "generated_by" TEXT NOT NULL,
    CONSTRAINT "loyalty_leaderboard_snapshots_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_leaderboard_snapshot_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "snapshot_id" TEXT NOT NULL,
    "rank" INTEGER NOT NULL,
    "customer_id" TEXT NOT NULL,
    "net_eligible_amount_cents" INTEGER NOT NULL,
    "qualifying_days" INTEGER NOT NULL,
    "purchase_points" INTEGER NOT NULL,
    "frequency_points" INTEGER NOT NULL,
    "campaign_score" INTEGER NOT NULL,
    "eligible_purchase_count" INTEGER NOT NULL,
    "score_reached_at" DATETIME,
    CONSTRAINT "loyalty_leaderboard_snapshot_entries_snapshot_id_fkey" FOREIGN KEY ("snapshot_id") REFERENCES "loyalty_leaderboard_snapshots" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_exceptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "sale_id" TEXT,
    "refund_id" TEXT,
    "kind" TEXT NOT NULL,
    "detail" TEXT,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "resolved_by" TEXT,
    "resolved_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "loyalty_exceptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "loyalty_exceptions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "loyalty_birthday_awards" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "customer_id" TEXT NOT NULL,
    "award_year" INTEGER NOT NULL,
    "reward_type" TEXT NOT NULL,
    "points_awarded" INTEGER,
    "target_campaign_id" TEXT,
    "discount_type" TEXT,
    "discount_value_cents" INTEGER,
    "discount_percent" INTEGER,
    "voucher_status" TEXT,
    "expires_at" DATETIME,
    "redeemed_sale_id" TEXT,
    "redeemed_at" DATETIME,
    "issued_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_by" TEXT NOT NULL,
    CONSTRAINT "loyalty_birthday_awards_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "loyalty_birthday_awards_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "loyalty_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "departments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parent_department_id" TEXT,
    "head_staff_id" TEXT,
    "head_name_snapshot" TEXT,
    "cost_center_code" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "departments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "departments_parent_department_id_fkey" FOREIGN KEY ("parent_department_id") REFERENCES "departments" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "department_members" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "staff_id" TEXT NOT NULL,
    "staff_name_snapshot" TEXT,
    "is_head" BOOLEAN NOT NULL DEFAULT false,
    "assigned_by" TEXT NOT NULL,
    "assigned_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "department_members_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "department_members_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "procurement_categories" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "parent_category_id" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "procurement_categories_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "procurement_categories_parent_category_id_fkey" FOREIGN KEY ("parent_category_id") REFERENCES "procurement_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "procurement_settings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "require_approval_for_requisitions" BOOLEAN NOT NULL DEFAULT true,
    "require_rfq_above_amount" DECIMAL,
    "min_quotations_for_award" INTEGER NOT NULL DEFAULT 1,
    "allow_direct_purchase_order" BOOLEAN NOT NULL DEFAULT true,
    "require_different_approver" BOOLEAN NOT NULL DEFAULT true,
    "allow_over_receipt" BOOLEAN NOT NULL DEFAULT false,
    "over_receipt_tolerance_pct" DECIMAL NOT NULL DEFAULT 0,
    "quantity_tolerance_pct" DECIMAL NOT NULL DEFAULT 2,
    "price_tolerance_pct" DECIMAL NOT NULL DEFAULT 1,
    "amount_tolerance_abs" DECIMAL NOT NULL DEFAULT 0,
    "require_three_way_match_before_invoice_approval" BOOLEAN NOT NULL DEFAULT true,
    "budget_enforcement_mode" TEXT NOT NULL DEFAULT 'warn',
    "require_putaway" BOOLEAN NOT NULL DEFAULT false,
    "putaway_blocks_po_closure" BOOLEAN NOT NULL DEFAULT false,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "procurement_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "approval_workflows" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "entity_type" TEXT NOT NULL,
    "min_amount" DECIMAL,
    "max_amount" DECIMAL,
    "department_id" TEXT,
    "category_id" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "approval_workflows_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "approval_workflows_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "approval_workflows_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "procurement_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "approval_workflow_steps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "workflow_id" TEXT NOT NULL,
    "step_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "approver_type" TEXT NOT NULL,
    "role_code" TEXT,
    "permission_key" TEXT,
    "user_id" TEXT,
    "user_name_snapshot" TEXT,
    "allow_self_approval" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "approval_workflow_steps_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "approval_workflow_steps_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "approval_workflows" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "approval_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "entity_number" TEXT,
    "workflow_id" TEXT,
    "workflow_name_snapshot" TEXT,
    "amount" DECIMAL,
    "department_id" TEXT,
    "category_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "current_step_order" INTEGER NOT NULL DEFAULT 1,
    "requested_by" TEXT NOT NULL,
    "requested_by_name_snapshot" TEXT,
    "requested_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "approval_requests_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "approval_requests_workflow_id_fkey" FOREIGN KEY ("workflow_id") REFERENCES "approval_workflows" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "approval_steps" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "approval_request_id" TEXT NOT NULL,
    "step_order" INTEGER NOT NULL,
    "name" TEXT NOT NULL,
    "approver_type" TEXT NOT NULL,
    "role_code" TEXT,
    "permission_key" TEXT,
    "user_id" TEXT,
    "user_name_snapshot" TEXT,
    "allow_self_approval" BOOLEAN NOT NULL DEFAULT false,
    "resolved_approver_id" TEXT,
    "resolved_approver_name_snapshot" TEXT,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "decided_by" TEXT,
    "decided_by_name_snapshot" TEXT,
    "decided_by_role_snapshot" TEXT,
    "decided_at" DATETIME,
    "comments" TEXT,
    "reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "approval_steps_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "approval_steps_approval_request_id_fkey" FOREIGN KEY ("approval_request_id") REFERENCES "approval_requests" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_requisitions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "requisition_number" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "requested_by" TEXT NOT NULL,
    "requested_by_name_snapshot" TEXT,
    "store_id" TEXT NOT NULL,
    "request_date" DATETIME NOT NULL,
    "required_date" DATETIME,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "purpose" TEXT NOT NULL,
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "currency" TEXT,
    "estimated_total" DECIMAL NOT NULL DEFAULT 0,
    "item_count" INTEGER NOT NULL DEFAULT 0,
    "preferred_supplier_id" TEXT,
    "preferred_supplier_name_snapshot" TEXT,
    "budget_id" TEXT,
    "approval_request_id" TEXT,
    "submitted_at" DATETIME,
    "submitted_by" TEXT,
    "approved_at" DATETIME,
    "approved_by" TEXT,
    "rejected_at" DATETIME,
    "rejected_by" TEXT,
    "rejection_reason" TEXT,
    "returned_at" DATETIME,
    "returned_by" TEXT,
    "return_reason" TEXT,
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "converted_rfq_id" TEXT,
    "converted_purchase_order_id" TEXT,
    "converted_at" DATETIME,
    "converted_by" TEXT,
    "version" INTEGER NOT NULL DEFAULT 0,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "purchase_requisitions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_requisitions_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_requisitions_store_id_fkey" FOREIGN KEY ("store_id") REFERENCES "stores" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_requisition_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "requisition_id" TEXT NOT NULL,
    "line_type" TEXT NOT NULL DEFAULT 'inventory',
    "item_id" TEXT,
    "variant_id" TEXT,
    "item_name_snapshot" TEXT,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "description" TEXT,
    "category_id" TEXT,
    "quantity" DECIMAL NOT NULL,
    "unit_of_measure" TEXT,
    "base_price" DECIMAL,
    "estimated_unit_price" DECIMAL NOT NULL DEFAULT 0,
    "estimated_line_total" DECIMAL NOT NULL DEFAULT 0,
    "quantity_rfqd" DECIMAL NOT NULL DEFAULT 0,
    "quantity_ordered" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "purchase_requisition_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_requisition_items_requisition_id_fkey" FOREIGN KEY ("requisition_id") REFERENCES "purchase_requisitions" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "purchase_requisition_items_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "procurement_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "procurement_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "entity_number" TEXT,
    "event_type" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_name_snapshot" TEXT,
    "actor_role_snapshot" TEXT,
    "previous_value" JSONB,
    "new_value" JSONB,
    "reason" TEXT,
    "ip" TEXT,
    "occurred_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "seq" BIGINT NOT NULL DEFAULT 0,
    CONSTRAINT "procurement_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "attachments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "filename" TEXT NOT NULL,
    "original_filename" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_path" TEXT NOT NULL,
    "description" TEXT,
    "uploaded_by" TEXT NOT NULL,
    "uploaded_by_name_snapshot" TEXT,
    "deleted_at" DATETIME,
    "deleted_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "attachments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "recipient_staff_id" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "link_path" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "read_at" DATETIME,
    "dismissed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "notifications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "rfqs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_number" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "request_date" DATETIME NOT NULL,
    "submission_deadline" DATETIME,
    "delivery_requirements" TEXT,
    "payment_terms" TEXT,
    "notes" TEXT,
    "awarded_quotation_id" TEXT,
    "awarded_supplier_id" TEXT,
    "awarded_supplier_name_snapshot" TEXT,
    "evaluation_date" DATETIME,
    "evaluated_by" TEXT,
    "evaluation_notes" TEXT,
    "selection_reason" TEXT,
    "sent_at" DATETIME,
    "sent_by" TEXT,
    "closed_at" DATETIME,
    "closed_by" TEXT,
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "converted_purchase_order_id" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "rfqs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "rfq_requisitions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "requisition_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "rfq_requisitions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "rfq_requisitions_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "rfq_requisitions_requisition_id_fkey" FOREIGN KEY ("requisition_id") REFERENCES "purchase_requisitions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "rfq_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "line_type" TEXT NOT NULL DEFAULT 'inventory',
    "item_id" TEXT,
    "variant_id" TEXT,
    "item_name_snapshot" TEXT,
    "variant_name_snapshot" TEXT,
    "sku_snapshot" TEXT,
    "description" TEXT,
    "category_id" TEXT,
    "quantity" DECIMAL NOT NULL,
    "unit_of_measure" TEXT,
    "specifications" TEXT,
    "source_requisition_item_id" TEXT,
    "notes" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "rfq_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "rfq_items_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "rfq_invitations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "status" TEXT NOT NULL DEFAULT 'invited',
    "invited_by" TEXT NOT NULL,
    "invited_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" DATETIME,
    "declined_at" DATETIME,
    "decline_reason" TEXT,
    CONSTRAINT "rfq_invitations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "rfq_invitations_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_quotations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "quotation_number" TEXT NOT NULL,
    "supplier_reference" TEXT,
    "quotation_date" DATETIME NOT NULL,
    "valid_until" DATETIME,
    "lead_time_days" INTEGER,
    "delivery_date" DATETIME,
    "payment_terms" TEXT,
    "warranty" TEXT,
    "currency" TEXT,
    "subtotal" DECIMAL NOT NULL DEFAULT 0,
    "discount_total" DECIMAL NOT NULL DEFAULT 0,
    "tax_total" DECIMAL NOT NULL DEFAULT 0,
    "shipping_total" DECIMAL NOT NULL DEFAULT 0,
    "other_charges_total" DECIMAL NOT NULL DEFAULT 0,
    "grand_total" DECIMAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'submitted',
    "revision_number" INTEGER NOT NULL DEFAULT 1,
    "supersedes_quotation_id" TEXT,
    "notes" TEXT,
    "converted_purchase_order_id" TEXT,
    "submitted_by" TEXT NOT NULL,
    "submitted_by_name_snapshot" TEXT,
    "submitted_by_role_snapshot" TEXT,
    "submitted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "supplier_quotations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_quotations_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_quotation_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "quotation_id" TEXT NOT NULL,
    "rfq_item_id" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL,
    "unit_price" DECIMAL NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL NOT NULL DEFAULT 0,
    "line_total" DECIMAL NOT NULL DEFAULT 0,
    "lead_time_days" INTEGER,
    "supplier_item_id" TEXT,
    "supplier_variant_id" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "supplier_quotation_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_quotation_items_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "supplier_quotations" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "supplier_quotation_items_rfq_item_id_fkey" FOREIGN KEY ("rfq_item_id") REFERENCES "rfq_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "quotation_evaluation_criteria" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "rfq_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "weight_pct" DECIMAL NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "quotation_evaluation_criteria_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quotation_evaluation_criteria_rfq_id_fkey" FOREIGN KEY ("rfq_id") REFERENCES "rfqs" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "quotation_evaluation_scores" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "quotation_id" TEXT NOT NULL,
    "criterion_id" TEXT NOT NULL,
    "score" DECIMAL NOT NULL,
    "notes" TEXT,
    "scored_by" TEXT NOT NULL,
    "scored_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "quotation_evaluation_scores_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "quotation_evaluation_scores_quotation_id_fkey" FOREIGN KEY ("quotation_id") REFERENCES "supplier_quotations" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "quotation_evaluation_scores_criterion_id_fkey" FOREIGN KEY ("criterion_id") REFERENCES "quotation_evaluation_criteria" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "invoice_number" TEXT NOT NULL,
    "supplier_invoice_number" TEXT NOT NULL,
    "sent_at" DATETIME,
    "purchase_order_id" TEXT NOT NULL,
    "po_number_snapshot" TEXT,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "invoice_date" DATETIME NOT NULL,
    "due_date" DATETIME,
    "currency" TEXT,
    "subtotal" DECIMAL NOT NULL DEFAULT 0,
    "discount_total" DECIMAL NOT NULL DEFAULT 0,
    "tax_total" DECIMAL NOT NULL DEFAULT 0,
    "shipping_total" DECIMAL NOT NULL DEFAULT 0,
    "other_charges_total" DECIMAL NOT NULL DEFAULT 0,
    "grand_total" DECIMAL NOT NULL DEFAULT 0,
    "valid_vat_invoice" BOOLEAN,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "verified_at" DATETIME,
    "verified_by" TEXT,
    "approved_at" DATETIME,
    "approved_by" TEXT,
    "approval_request_id" TEXT,
    "disputed_at" DATETIME,
    "disputed_by" TEXT,
    "dispute_reason" TEXT,
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "supplier_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_invoice_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "purchase_order_item_id" TEXT NOT NULL,
    "line_type" TEXT NOT NULL DEFAULT 'inventory',
    "item_name_snapshot" TEXT,
    "description" TEXT,
    "quantity" DECIMAL NOT NULL,
    "unit_price" DECIMAL NOT NULL DEFAULT 0,
    "discount_amount" DECIMAL NOT NULL DEFAULT 0,
    "discount_note" TEXT,
    "tax_amount" DECIMAL NOT NULL DEFAULT 0,
    "line_total" DECIMAL NOT NULL DEFAULT 0,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "supplier_invoice_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_invoice_items_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "supplier_invoices" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "invoice_discrepancies" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "invoice_item_id" TEXT,
    "type" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "resolved_at" DATETIME,
    "resolved_by" TEXT,
    "resolution" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "invoice_discrepancies_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "invoice_discrepancies_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "supplier_invoices" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "three_way_matches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "result" TEXT NOT NULL,
    "run_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "run_by" TEXT NOT NULL,
    "overridden_at" DATETIME,
    "overridden_by" TEXT,
    "override_reason" TEXT,
    CONSTRAINT "three_way_matches_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "three_way_matches_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "supplier_invoices" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "three_way_match_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "match_id" TEXT NOT NULL,
    "purchase_order_item_id" TEXT NOT NULL,
    "invoice_item_id" TEXT NOT NULL,
    "ordered_quantity" DECIMAL NOT NULL,
    "received_quantity" DECIMAL NOT NULL,
    "invoiced_quantity" DECIMAL NOT NULL,
    "po_unit_price" DECIMAL NOT NULL,
    "invoice_unit_price" DECIMAL NOT NULL,
    "quantity_variance_pct" DECIMAL,
    "price_variance_pct" DECIMAL,
    "within_tolerance" BOOLEAN NOT NULL,
    "notes" TEXT,
    CONSTRAINT "three_way_match_lines_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "three_way_match_lines_match_id_fkey" FOREIGN KEY ("match_id") REFERENCES "three_way_matches" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "three_way_match_lines_invoice_item_id_fkey" FOREIGN KEY ("invoice_item_id") REFERENCES "supplier_invoice_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "budgets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "department_id" TEXT NOT NULL,
    "procurement_category_id" TEXT,
    "name" TEXT NOT NULL,
    "period_start" DATETIME NOT NULL,
    "period_end" DATETIME NOT NULL,
    "allocated_amount" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'open',
    "closed_at" DATETIME,
    "closed_by" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "budgets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "budgets_department_id_fkey" FOREIGN KEY ("department_id") REFERENCES "departments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "budgets_procurement_category_id_fkey" FOREIGN KEY ("procurement_category_id") REFERENCES "procurement_categories" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "budget_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "budget_id" TEXT NOT NULL,
    "transaction_type" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT NOT NULL,
    "source_number_snapshot" TEXT,
    "actor_id" TEXT NOT NULL,
    "notes" TEXT,
    "occurred_at" DATETIME NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "budget_transactions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "budget_transactions_budget_id_fkey" FOREIGN KEY ("budget_id") REFERENCES "budgets" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_returns" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "return_number" TEXT NOT NULL,
    "purchase_order_id" TEXT NOT NULL,
    "po_number_snapshot" TEXT,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "return_date" DATETIME NOT NULL,
    "reason" TEXT NOT NULL,
    "resolution" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "submitted_at" DATETIME,
    "submitted_by" TEXT,
    "approved_at" DATETIME,
    "approved_by" TEXT,
    "approval_request_id" TEXT,
    "posted_at" DATETIME,
    "posted_by" TEXT,
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "purchase_returns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "purchase_return_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "return_id" TEXT NOT NULL,
    "purchase_receipt_item_id" TEXT NOT NULL,
    "purchase_order_item_id" TEXT NOT NULL,
    "item_name_snapshot" TEXT,
    "quantity" DECIMAL NOT NULL,
    "unit_cost" DECIMAL NOT NULL DEFAULT 0,
    "line_total" DECIMAL NOT NULL DEFAULT 0,
    "reason" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "quarantine_record_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "purchase_return_items_quarantine_record_id_fkey" FOREIGN KEY ("quarantine_record_id") REFERENCES "quarantine_records" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "purchase_return_items_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "purchase_return_items_return_id_fkey" FOREIGN KEY ("return_id") REFERENCES "purchase_returns" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_credit_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "credit_number" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "purchase_return_id" TEXT,
    "supplier_reference" TEXT,
    "credit_date" DATETIME NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "cancelled_at" DATETIME,
    "cancelled_by" TEXT,
    "cancellation_reason" TEXT,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "supplier_credit_notes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_credit_notes_purchase_return_id_fkey" FOREIGN KEY ("purchase_return_id") REFERENCES "purchase_returns" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_credit_applications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "credit_note_id" TEXT NOT NULL,
    "supplier_invoice_id" TEXT NOT NULL,
    "invoice_number_snapshot" TEXT,
    "amount" DECIMAL NOT NULL,
    "applied_by" TEXT NOT NULL,
    "applied_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "notes" TEXT,
    CONSTRAINT "supplier_credit_applications_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_credit_applications_credit_note_id_fkey" FOREIGN KEY ("credit_note_id") REFERENCES "supplier_credit_notes" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "payment_number" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "payment_date" DATETIME NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT,
    "method" TEXT NOT NULL,
    "reference_number" TEXT,
    "paid_from_account_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'posted',
    "voided_at" DATETIME,
    "voided_by" TEXT,
    "void_reason" TEXT,
    "notes" TEXT,
    "idempotency_key" TEXT,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "supplier_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_payment_allocations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "supplier_invoice_id" TEXT NOT NULL,
    "invoice_number_snapshot" TEXT,
    "amount" DECIMAL NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "supplier_payment_allocations_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "supplier_payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payments" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "supplier_payment_allocations_supplier_invoice_id_fkey" FOREIGN KEY ("supplier_invoice_id") REFERENCES "supplier_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_performance_snapshots" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "supplier_id" TEXT NOT NULL,
    "supplier_name_snapshot" TEXT,
    "period_start" DATETIME NOT NULL,
    "period_end" DATETIME NOT NULL,
    "on_time_delivery_rate_pct" DECIMAL,
    "on_time_sample_size" INTEGER NOT NULL DEFAULT 0,
    "quality_rate_pct" DECIMAL,
    "quality_sample_size" INTEGER NOT NULL DEFAULT 0,
    "responsiveness_rate_pct" DECIMAL,
    "responsiveness_sample_size" INTEGER NOT NULL DEFAULT 0,
    "overall_score_pct" DECIMAL,
    "computed_by" TEXT NOT NULL,
    "computed_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "supplier_performance_snapshots_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "supplier_scoring_weights" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "on_time_weight_pct" DECIMAL NOT NULL DEFAULT 40,
    "quality_weight_pct" DECIMAL NOT NULL DEFAULT 40,
    "responsiveness_weight_pct" DECIMAL NOT NULL DEFAULT 20,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "supplier_scoring_weights_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_accounts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "account_code" TEXT NOT NULL,
    "account_name" TEXT NOT NULL,
    "account_type" TEXT NOT NULL,
    "account_subtype" TEXT,
    "parent_account_id" TEXT,
    "description" TEXT,
    "normal_balance" TEXT NOT NULL,
    "is_system_account" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "created_by" TEXT,
    "updated_by" TEXT,
    CONSTRAINT "accounting_accounts_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_accounts_parent_account_id_fkey" FOREIGN KEY ("parent_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "journal_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "journal_number" TEXT NOT NULL,
    "transaction_date" DATETIME NOT NULL,
    "posting_date" DATETIME,
    "description" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "source_type" TEXT NOT NULL,
    "source_id" TEXT,
    "source_reference" TEXT,
    "reversal_of_journal_entry_id" TEXT,
    "store_id" TEXT,
    "business_unit_id" TEXT,
    "created_by" TEXT NOT NULL,
    "posted_by" TEXT,
    "reversed_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "posted_at" DATETIME,
    "reversed_at" DATETIME,
    CONSTRAINT "journal_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_reversal_of_journal_entry_id_fkey" FOREIGN KEY ("reversal_of_journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "journal_entries_business_unit_id_fkey" FOREIGN KEY ("business_unit_id") REFERENCES "business_units" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "journal_entry_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "journal_entry_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "description" TEXT,
    "debit_amount" DECIMAL NOT NULL DEFAULT 0,
    "credit_amount" DECIMAL NOT NULL DEFAULT 0,
    "store_id" TEXT,
    "source_line_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "journal_entry_lines_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "journal_entry_lines_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_posting_rules" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "debit_account_id" TEXT NOT NULL,
    "credit_account_id" TEXT NOT NULL,
    "category_filter" TEXT,
    "store_id" TEXT,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "accounting_posting_rules_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_posting_rules_debit_account_id_fkey" FOREIGN KEY ("debit_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_posting_rules_credit_account_id_fkey" FOREIGN KEY ("credit_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_expenses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "expense_number" TEXT NOT NULL,
    "transaction_date" DATETIME NOT NULL,
    "expense_account_id" TEXT NOT NULL,
    "payment_account_id" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "tax_amount" DECIMAL,
    "vat_claimable" BOOLEAN NOT NULL DEFAULT false,
    "description" TEXT NOT NULL,
    "vendor" TEXT,
    "reference" TEXT,
    "store_id" TEXT,
    "attachment_url" TEXT,
    "journal_entry_id" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "accounting_expenses_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_expenses_expense_account_id_fkey" FOREIGN KEY ("expense_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_expenses_payment_account_id_fkey" FOREIGN KEY ("payment_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_expenses_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_failed_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_id" TEXT,
    "payload" JSONB NOT NULL,
    "error_message" TEXT NOT NULL,
    "resolved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" DATETIME,
    CONSTRAINT "accounting_failed_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_settings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "locked_through_date" DATETIME,
    "fiscal_year_start_month" INTEGER NOT NULL DEFAULT 1,
    "posting_frequency" TEXT NOT NULL DEFAULT 'REALTIME',
    "updated_by" TEXT,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "accounting_settings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_bank_statements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "account_id" TEXT NOT NULL,
    "period_start" DATETIME NOT NULL,
    "period_end" DATETIME NOT NULL,
    "beginning_balance" DECIMAL NOT NULL,
    "ending_balance" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'IN_PROGRESS',
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" DATETIME,
    CONSTRAINT "accounting_bank_statements_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_bank_statements_account_id_fkey" FOREIGN KEY ("account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_bank_statement_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "statement_id" TEXT NOT NULL,
    "transaction_date" DATETIME NOT NULL,
    "description" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "matched_journal_entry_line_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounting_bank_statement_lines_statement_id_fkey" FOREIGN KEY ("statement_id") REFERENCES "accounting_bank_statements" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_bank_statement_lines_matched_journal_entry_line_id_fkey" FOREIGN KEY ("matched_journal_entry_line_id") REFERENCES "journal_entry_lines" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_fixed_assets" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "asset_number" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "asset_account_id" TEXT NOT NULL,
    "accumulated_depreciation_account_id" TEXT NOT NULL,
    "depreciation_expense_account_id" TEXT NOT NULL,
    "acquisition_date" DATETIME NOT NULL,
    "cost" DECIMAL NOT NULL,
    "useful_life_months" INTEGER NOT NULL,
    "salvage_value" DECIMAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "store_id" TEXT,
    "disposal_journal_entry_id" TEXT,
    "disposal_proceeds" DECIMAL,
    "disposed_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "accounting_fixed_assets_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_fixed_assets_asset_account_id_fkey" FOREIGN KEY ("asset_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_fixed_assets_accumulated_depreciation_account_id_fkey" FOREIGN KEY ("accumulated_depreciation_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_fixed_assets_depreciation_expense_account_id_fkey" FOREIGN KEY ("depreciation_expense_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_fixed_assets_disposal_journal_entry_id_fkey" FOREIGN KEY ("disposal_journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "accounting_depreciation_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "fixed_asset_id" TEXT NOT NULL,
    "period_month" DATETIME NOT NULL,
    "amount" DECIMAL NOT NULL,
    "journal_entry_id" TEXT NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "accounting_depreciation_entries_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_depreciation_entries_fixed_asset_id_fkey" FOREIGN KEY ("fixed_asset_id") REFERENCES "accounting_fixed_assets" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "accounting_depreciation_entries_journal_entry_id_fkey" FOREIGN KEY ("journal_entry_id") REFERENCES "journal_entries" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_tax_codes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "rate_percent" DECIMAL NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_tax_codes_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_revenue_account_mappings" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "store_id" TEXT,
    "revenue_account_id" TEXT NOT NULL,
    "tax_account_id" TEXT,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_revenue_account_mappings_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ar_revenue_account_mappings_revenue_account_id_fkey" FOREIGN KEY ("revenue_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ar_revenue_account_mappings_tax_account_id_fkey" FOREIGN KEY ("tax_account_id") REFERENCES "accounting_accounts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "invoice_number" TEXT,
    "invoice_type" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "customer_id" TEXT,
    "customer_name_snapshot" TEXT,
    "customer_phone_snapshot" TEXT,
    "customer_email_snapshot" TEXT,
    "issue_date" DATETIME,
    "due_date" DATETIME,
    "service_period_start" DATETIME,
    "service_period_end" DATETIME,
    "subtotal" DECIMAL NOT NULL DEFAULT 0,
    "discount_total" DECIMAL NOT NULL DEFAULT 0,
    "tax_total" DECIMAL NOT NULL DEFAULT 0,
    "service_charge_total" DECIMAL NOT NULL DEFAULT 0,
    "gross_total" DECIMAL NOT NULL DEFAULT 0,
    "credit_note_total" DECIMAL NOT NULL DEFAULT 0,
    "adjusted_total" DECIMAL NOT NULL DEFAULT 0,
    "amount_paid" DECIMAL NOT NULL DEFAULT 0,
    "customer_credit_applied" DECIMAL NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL NOT NULL DEFAULT 0,
    "balance_due" DECIMAL NOT NULL DEFAULT 0,
    "notes" TEXT,
    "terms_and_conditions" TEXT,
    "template_id" TEXT,
    "source_system" TEXT NOT NULL DEFAULT 'posibli',
    "source_reference" TEXT,
    "booking_reference" TEXT,
    "integration_client_id" TEXT,
    "deposit_required" DECIMAL,
    "expiration_date" DATETIME,
    "source_proforma_id" TEXT,
    "converted_to_invoice_id" TEXT,
    "converted_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "issued_by" TEXT,
    "cancelled_by" TEXT,
    "cancel_reason" TEXT,
    "voided_by" TEXT,
    "void_reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "issued_at" DATETIME,
    "cancelled_at" DATETIME,
    "voided_at" DATETIME,
    "version" INTEGER NOT NULL DEFAULT 0,
    "metadata" JSONB,
    CONSTRAINT "ar_invoices_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ar_invoices_template_id_fkey" FOREIGN KEY ("template_id") REFERENCES "ar_invoice_templates" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ar_invoices_source_proforma_id_fkey" FOREIGN KEY ("source_proforma_id") REFERENCES "ar_invoices" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_invoice_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "invoice_type" TEXT,
    "logo_url" TEXT,
    "accent_color" TEXT,
    "header_text" TEXT,
    "body_content" TEXT,
    "footer_text" TEXT,
    "payment_instructions" TEXT,
    "terms_and_conditions" TEXT,
    "show_booking_reference" BOOLEAN NOT NULL DEFAULT true,
    "show_tax_breakdown" BOOLEAN NOT NULL DEFAULT true,
    "show_payment_instructions" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_invoice_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "receipt_templates" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "blocks" JSONB NOT NULL,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "receipt_templates_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_invoice_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoice_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "line_number" INTEGER NOT NULL,
    "item_id" TEXT,
    "item_code" TEXT,
    "description" TEXT NOT NULL,
    "classification" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_of_measure" TEXT,
    "unit_price" DECIMAL NOT NULL,
    "gross_amount" DECIMAL NOT NULL,
    "discount_amount" DECIMAL NOT NULL DEFAULT 0,
    "tax_code_id" TEXT,
    "tax_rate" DECIMAL NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL NOT NULL DEFAULT 0,
    "service_charge_amount" DECIMAL NOT NULL DEFAULT 0,
    "net_amount" DECIMAL NOT NULL,
    "revenue_account_id" TEXT,
    "tax_account_id" TEXT,
    "service_period_start" DATETIME,
    "service_period_end" DATETIME,
    "metadata" JSONB,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "ar_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_invoice_status_history" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoice_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "from_status" TEXT,
    "to_status" TEXT NOT NULL,
    "changed_by" TEXT NOT NULL,
    "changed_by_type" TEXT NOT NULL DEFAULT 'USER',
    "reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_invoice_status_history_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "ar_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_credit_notes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "credit_note_number" TEXT,
    "invoice_id" TEXT NOT NULL,
    "customer_id" TEXT,
    "customer_name_snapshot" TEXT,
    "booking_reference" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "reason_code" TEXT NOT NULL,
    "explanation" TEXT NOT NULL,
    "source_reference" TEXT,
    "subtotal" DECIMAL NOT NULL DEFAULT 0,
    "discount_reversal" DECIMAL NOT NULL DEFAULT 0,
    "tax_reversal" DECIMAL NOT NULL DEFAULT 0,
    "total_credit" DECIMAL NOT NULL,
    "resulting_customer_credit_id" TEXT,
    "refunded_amount" DECIMAL NOT NULL DEFAULT 0,
    "created_by" TEXT NOT NULL,
    "approved_by" TEXT,
    "issued_by" TEXT,
    "voided_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "issued_at" DATETIME,
    "voided_at" DATETIME,
    "integration_client_id" TEXT,
    CONSTRAINT "ar_credit_notes_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "ar_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_credit_note_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "credit_note_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "invoice_line_id" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL NOT NULL DEFAULT 1,
    "unit_amount" DECIMAL NOT NULL,
    "discount_reversal" DECIMAL NOT NULL DEFAULT 0,
    "tax_reversal" DECIMAL NOT NULL DEFAULT 0,
    "total_amount" DECIMAL NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_credit_note_lines_credit_note_id_fkey" FOREIGN KEY ("credit_note_id") REFERENCES "ar_credit_notes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_customer_credits" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "customer_id" TEXT NOT NULL,
    "source_type" TEXT NOT NULL,
    "source_credit_note_id" TEXT,
    "source_payment_id" TEXT,
    "original_amount" DECIMAL NOT NULL,
    "available_balance" DECIMAL NOT NULL,
    "applied_amount" DECIMAL NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL NOT NULL DEFAULT 0,
    "expiration_date" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_customer_credits_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_customer_credit_transactions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "customer_credit_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "invoice_id" TEXT,
    "refund_id" TEXT,
    "performed_by" TEXT NOT NULL,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_customer_credit_transactions_customer_credit_id_fkey" FOREIGN KEY ("customer_credit_id") REFERENCES "ar_customer_credits" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "customer_id" TEXT,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "method" TEXT NOT NULL,
    "tendered_amount" DECIMAL,
    "change_amount" DECIMAL,
    "reference_number" TEXT,
    "status" TEXT NOT NULL DEFAULT 'COMPLETED',
    "terminal_id" TEXT,
    "terminal_name" TEXT,
    "shift_id" TEXT,
    "shift_number" TEXT,
    "pos_transaction_id" TEXT,
    "pos_transaction_number" TEXT,
    "received_by" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "notes" TEXT,
    "integration_client_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_payment_allocations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "payment_id" TEXT NOT NULL,
    "invoice_id" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "allocated_by" TEXT NOT NULL,
    "allocated_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reversal_status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "ar_payments" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ar_payment_allocations_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "ar_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_payment_reversals" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "payment_allocation_id" TEXT NOT NULL,
    "reversed_amount" DECIMAL NOT NULL,
    "reason" TEXT NOT NULL,
    "performed_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_payment_reversals_payment_allocation_id_fkey" FOREIGN KEY ("payment_allocation_id") REFERENCES "ar_payment_allocations" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_refunds" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "store_id" TEXT,
    "refund_number" TEXT,
    "customer_id" TEXT,
    "invoice_id" TEXT,
    "source_payment_id" TEXT,
    "source_customer_credit_id" TEXT,
    "amount" DECIMAL NOT NULL,
    "method" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "reason" TEXT NOT NULL,
    "requested_by" TEXT NOT NULL,
    "approved_by" TEXT,
    "completed_by" TEXT,
    "idempotency_key" TEXT NOT NULL,
    "integration_client_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "completed_at" DATETIME,
    CONSTRAINT "ar_refunds_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ar_refunds_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "ar_invoices" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "ar_refunds_source_payment_id_fkey" FOREIGN KEY ("source_payment_id") REFERENCES "ar_payments" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_integration_clients" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "client_id" TEXT NOT NULL,
    "client_secret_hash" TEXT NOT NULL,
    "allowed_store_ids" JSONB NOT NULL DEFAULT '[]',
    "scopes" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "last_used_at" DATETIME,
    "secret_rotated_at" DATETIME,
    "secret_rotated_by" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_integration_clients_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_idempotency_records" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "scope_key" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "endpoint" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "response_status" INTEGER NOT NULL,
    "response_body" JSONB NOT NULL,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ar_webhook_endpoints" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT,
    "url" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "description" TEXT,
    "events" JSONB NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ar_webhook_endpoints_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ar_webhook_deliveries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "endpoint_id" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempt_count" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "response_status" INTEGER,
    "last_error" TEXT,
    "delivered_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ar_webhook_deliveries_endpoint_id_fkey" FOREIGN KEY ("endpoint_id") REFERENCES "ar_webhook_endpoints" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "scheduled_job_configs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "job_key" TEXT NOT NULL,
    "cron_pattern" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" TEXT,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "tenant_scheduled_jobs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "owner_id" TEXT NOT NULL,
    "job_key" TEXT NOT NULL,
    "cron_pattern" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updated_by" TEXT,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "scheduled_job_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "job_key" TEXT NOT NULL,
    "owner_id" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "error" TEXT,
    "started_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" DATETIME
);

-- CreateTable
CREATE TABLE "low_stock_alert_state" (
    "owner_id" TEXT NOT NULL PRIMARY KEY,
    "notified_keys" JSONB NOT NULL DEFAULT '[]',
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "stock_alert_state" (
    "owner_id" TEXT NOT NULL PRIMARY KEY,
    "overstock_keys" JSONB NOT NULL DEFAULT '[]',
    "dead_stock_keys" JSONB NOT NULL DEFAULT '[]',
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "promotion_campaigns" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "public_label" TEXT,
    "internal_notes" TEXT,
    "offer_type" TEXT NOT NULL,
    "offer_config" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "requires_voucher" BOOLEAN NOT NULL DEFAULT false,
    "start_at" DATETIME,
    "end_at" DATETIME,
    "timezone" TEXT NOT NULL DEFAULT 'Asia/Manila',
    "weekdays" JSONB NOT NULL DEFAULT '[]',
    "daily_start_minute" INTEGER,
    "daily_end_minute" INTEGER,
    "store_ids" JSONB NOT NULL DEFAULT '[]',
    "terminal_ids" JSONB NOT NULL DEFAULT '[]',
    "channels" JSONB NOT NULL DEFAULT '[]',
    "item_ids" JSONB NOT NULL DEFAULT '[]',
    "variant_ids" JSONB NOT NULL DEFAULT '[]',
    "category_ids" JSONB NOT NULL DEFAULT '[]',
    "excluded_item_ids" JSONB NOT NULL DEFAULT '[]',
    "excluded_variant_ids" JSONB NOT NULL DEFAULT '[]',
    "excluded_category_ids" JSONB NOT NULL DEFAULT '[]',
    "min_spend_cents" INTEGER,
    "min_quantity" INTEGER,
    "customer_scope" TEXT NOT NULL DEFAULT 'all',
    "customer_ids" JSONB NOT NULL DEFAULT '[]',
    "loyalty_campaign_id" TEXT,
    "loyalty_min_points" INTEGER,
    "max_uses_total" INTEGER,
    "max_uses_per_customer" INTEGER,
    "max_discount_per_sale_cents" INTEGER,
    "max_applications_per_sale" INTEGER,
    "budget_cents" INTEGER,
    "combinable" BOOLEAN NOT NULL DEFAULT false,
    "priority" INTEGER NOT NULL DEFAULT 0,
    "allow_manual_discount" BOOLEAN NOT NULL DEFAULT false,
    "refund_policy" TEXT NOT NULL DEFAULT 'no_restore',
    "uses_reserved" INTEGER NOT NULL DEFAULT 0,
    "uses_redeemed" INTEGER NOT NULL DEFAULT 0,
    "discount_reserved_cents" INTEGER NOT NULL DEFAULT 0,
    "discount_redeemed_cents" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "duplicated_from_id" TEXT,
    "activated_at" DATETIME,
    "activated_by" TEXT,
    "paused_at" DATETIME,
    "archived_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "promotion_campaigns_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_campaign_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "snapshot" JSONB NOT NULL,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_campaign_versions_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_voucher_batches" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code_type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "prefix" TEXT,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_voucher_batches_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_vouchers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "batch_id" TEXT,
    "code" TEXT NOT NULL,
    "code_type" TEXT NOT NULL DEFAULT 'unique',
    "customer_id" TEXT,
    "customer_name_snapshot" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "max_uses" INTEGER,
    "uses_reserved" INTEGER NOT NULL DEFAULT 0,
    "uses_redeemed" INTEGER NOT NULL DEFAULT 0,
    "valid_from" DATETIME,
    "expires_at" DATETIME,
    "source" TEXT NOT NULL DEFAULT 'manual',
    "issuance_key" TEXT,
    "issuance_rule_id" TEXT,
    "issue_reason" TEXT,
    "issued_by" TEXT NOT NULL,
    "issued_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "revoked_at" DATETIME,
    "revoked_by" TEXT,
    "revoked_reason" TEXT,
    CONSTRAINT "promotion_vouchers_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "promotion_vouchers_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "promotion_vouchers_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "promotion_voucher_batches" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_redemptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "idempotency_key" TEXT,
    "status" TEXT NOT NULL,
    "channel" TEXT NOT NULL DEFAULT 'pos',
    "store_id" TEXT,
    "terminal_id" TEXT,
    "customer_id" TEXT,
    "customer_name" TEXT,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT,
    "subtotal_cents" INTEGER NOT NULL,
    "eligible_cents" INTEGER NOT NULL DEFAULT 0,
    "total_discount_cents" INTEGER NOT NULL,
    "manual_discount_cents" INTEGER NOT NULL DEFAULT 0,
    "refunded_discount_cents" INTEGER NOT NULL DEFAULT 0,
    "refunded_net_cents" INTEGER NOT NULL DEFAULT 0,
    "snapshot" JSONB NOT NULL,
    "reserved_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" DATETIME,
    "payment_state" TEXT NOT NULL DEFAULT 'pending',
    "redeemed_at" DATETIME,
    "released_at" DATETIME,
    "release_reason" TEXT,
    "over_limit" BOOLEAN NOT NULL DEFAULT false,
    "restored_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "promotion_redemptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_redemption_offers" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "redemption_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "campaign_version" INTEGER NOT NULL,
    "voucher_id" TEXT,
    "customer_id" TEXT,
    "label" TEXT NOT NULL,
    "offer_type" TEXT NOT NULL,
    "discount_cents" INTEGER NOT NULL,
    "applications" INTEGER NOT NULL DEFAULT 1,
    "status" TEXT NOT NULL,
    "overridden" BOOLEAN NOT NULL DEFAULT false,
    "override_reason" TEXT,
    "override_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_redemption_offers_redemption_id_fkey" FOREIGN KEY ("redemption_id") REFERENCES "promotion_redemptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "promotion_redemption_offers_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_line_allocations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "offer_id" TEXT NOT NULL,
    "line_index" INTEGER NOT NULL,
    "item_id" TEXT NOT NULL,
    "variant_id" TEXT,
    "item_name" TEXT,
    "qualifying_qty" INTEGER NOT NULL DEFAULT 0,
    "rewarded_qty" INTEGER NOT NULL DEFAULT 0,
    "discount_cents" INTEGER NOT NULL,
    "is_free_gift" BOOLEAN NOT NULL DEFAULT false,
    "unit_cost_cents" INTEGER,
    CONSTRAINT "promotion_line_allocations_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "promotion_redemption_offers" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_refund_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "redemption_id" TEXT NOT NULL,
    "refund_id" TEXT NOT NULL,
    "refunded_net_cents" INTEGER NOT NULL,
    "discount_returned_cents" INTEGER NOT NULL,
    "full_refund" BOOLEAN NOT NULL,
    "restored" BOOLEAN NOT NULL DEFAULT false,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "review_reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "promotion_refund_events_redemption_id_fkey" FOREIGN KEY ("redemption_id") REFERENCES "promotion_redemptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_issuance_rules" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "campaign_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "trigger" TEXT NOT NULL,
    "config" JSONB NOT NULL DEFAULT '{}',
    "validity_days" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "created_by" TEXT NOT NULL,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "promotion_issuance_rules_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "promotion_campaigns" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "promotion_attempts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "store_id" TEXT,
    "customer_id" TEXT,
    "campaign_id" TEXT,
    "code_masked" TEXT,
    "code_hash" TEXT,
    "reason" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "promotion_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT,
    "store_id" TEXT,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "promotion_settings" (
    "tenant_id" TEXT NOT NULL PRIMARY KEY,
    "reservation_ttl_minutes" INTEGER NOT NULL DEFAULT 15,
    "max_external_hold_minutes" INTEGER NOT NULL DEFAULT 1440,
    "validation_failure_limit" INTEGER NOT NULL DEFAULT 10,
    "validation_window_minutes" INTEGER NOT NULL DEFAULT 10,
    "default_refund_policy" TEXT NOT NULL DEFAULT 'no_restore',
    "revoke_reward_on_full_refund" BOOLEAN NOT NULL DEFAULT true,
    "voucher_code_length" INTEGER NOT NULL DEFAULT 10,
    "updated_by" TEXT,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "partners" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "account_id" TEXT,
    "display_name" TEXT NOT NULL,
    "legal_name" TEXT,
    "contact_name" TEXT,
    "contact_email" TEXT,
    "contact_phone" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "suspended_at" DATETIME,
    "suspended_reason" TEXT,
    "default_billing_model" TEXT NOT NULL DEFAULT 'commission',
    "reseller_eligible" BOOLEAN NOT NULL DEFAULT false,
    "can_discount" BOOLEAN NOT NULL DEFAULT false,
    "max_discount_percent" DECIMAL,
    "commission_policy_id" TEXT,
    "wholesale_discount_percent" DECIMAL,
    "reseller_credit_days" INTEGER,
    "payout_details" JSONB,
    "notes" TEXT,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "partners_commission_policy_id_fkey" FOREIGN KEY ("commission_policy_id") REFERENCES "commission_policies" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "subscription_catalog_items" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "plan_code" TEXT,
    "feature_key" TEXT,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "mandatory" BOOLEAN NOT NULL DEFAULT false,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "price_monthly" DECIMAL,
    "price_annual" DECIMAL,
    "price_one_time" DECIMAL,
    "min_price_monthly" DECIMAL,
    "min_price_annual" DECIMAL,
    "min_price_one_time" DECIMAL,
    "wholesale_price_monthly" DECIMAL,
    "wholesale_price_annual" DECIMAL,
    "wholesale_price_one_time" DECIMAL,
    "included_business_units" INTEGER,
    "max_quantity" INTEGER,
    "requires_codes" JSONB NOT NULL DEFAULT '[]',
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "version" INTEGER NOT NULL DEFAULT 1,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "partner_services" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partner_id" TEXT NOT NULL,
    "catalog_item_id" TEXT NOT NULL,
    "permitted" BOOLEAN NOT NULL DEFAULT true,
    "offered" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "partner_services_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "partner_services_catalog_item_id_fkey" FOREIGN KEY ("catalog_item_id") REFERENCES "subscription_catalog_items" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_leads" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partner_id" TEXT NOT NULL,
    "business_name" TEXT NOT NULL,
    "contact_name" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "normalized_name" TEXT NOT NULL,
    "normalized_email" TEXT,
    "normalized_phone" TEXT,
    "source" TEXT,
    "notes" TEXT,
    "stage" TEXT NOT NULL DEFAULT 'submitted',
    "intended_services" JSONB NOT NULL DEFAULT '[]',
    "next_follow_up_at" DATETIME,
    "lost_reason" TEXT,
    "duplicate_status" TEXT NOT NULL DEFAULT 'none',
    "duplicate_matches" JSONB,
    "duplicate_resolved_by" TEXT,
    "duplicate_resolved_at" DATETIME,
    "duplicate_note" TEXT,
    "client_tenant_id" TEXT,
    "converted_at" DATETIME,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "partner_leads_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_lead_activities" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "lead_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "from_stage" TEXT,
    "to_stage" TEXT,
    "note" TEXT,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_lead_activities_lead_id_fkey" FOREIGN KEY ("lead_id") REFERENCES "partner_leads" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_client_assignments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "effective_from" DATETIME NOT NULL,
    "effective_to" DATETIME,
    "source" TEXT NOT NULL,
    "reason" TEXT,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "partner_client_assignments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "partner_client_assignments_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_assignment_requests" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "reason" TEXT,
    "requested_by" TEXT NOT NULL,
    "decided_by" TEXT,
    "decided_at" DATETIME,
    "decision_note" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "partner_quotes" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "lead_id" TEXT,
    "client_tenant_id" TEXT,
    "subscription_id" TEXT,
    "client_name" TEXT NOT NULL,
    "root_quote_id" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedes_quote_id" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "billing_model" TEXT NOT NULL,
    "billing_period" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "plan_code" TEXT NOT NULL,
    "feature_keys" JSONB NOT NULL DEFAULT '[]',
    "business_unit_limit" INTEGER,
    "recurring_subtotal" DECIMAL NOT NULL,
    "recurring_discount" DECIMAL NOT NULL,
    "recurring_total" DECIMAL NOT NULL,
    "one_time_total" DECIMAL NOT NULL,
    "tax_rate" DECIMAL NOT NULL DEFAULT 0,
    "first_invoice_tax" DECIMAL NOT NULL,
    "first_invoice_total" DECIMAL NOT NULL,
    "wholesale_recurring" DECIMAL,
    "wholesale_one_time" DECIMAL,
    "validation" JSONB NOT NULL,
    "requires_approval" BOOLEAN NOT NULL DEFAULT false,
    "approved_by" TEXT,
    "approved_at" DATETIME,
    "approval_note" TEXT,
    "policy_snapshot" JSONB,
    "notes" TEXT,
    "valid_until" DATETIME,
    "issued_at" DATETIME,
    "issued_by" TEXT,
    "accepted_at" DATETIME,
    "accepted_by" TEXT,
    "accepted_by_name" TEXT,
    "acceptance_method" TEXT,
    "acceptance_evidence" TEXT,
    "rejected_at" DATETIME,
    "rejection_reason" TEXT,
    "expired_at" DATETIME,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "partner_quotes_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_quote_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "quote_id" TEXT NOT NULL,
    "catalog_item_id" TEXT NOT NULL,
    "catalog_version" INTEGER NOT NULL,
    "code" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "charge_type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "list_unit_price" DECIMAL NOT NULL,
    "unit_price" DECIMAL NOT NULL,
    "floor_unit_price" DECIMAL,
    "discount_percent" DECIMAL NOT NULL,
    "line_total" DECIMAL NOT NULL,
    "wholesale_unit_price" DECIMAL,
    "wholesale_line_total" DECIMAL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "partner_quote_lines_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "partner_quotes" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "client_subscriptions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "source_quote_id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "billing_model" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending_payment',
    "currency" TEXT NOT NULL,
    "billing_period" TEXT NOT NULL,
    "current_package_id" TEXT,
    "pending_package_id" TEXT,
    "current_period_start" DATETIME,
    "current_period_end" DATETIME,
    "activated_at" DATETIME,
    "activation_basis" TEXT,
    "activation_note" TEXT,
    "cancel_at_period_end" BOOLEAN NOT NULL DEFAULT false,
    "cancellation_reason" TEXT,
    "cancelled_at" DATETIME,
    "onboarding_status" TEXT NOT NULL DEFAULT 'not_started',
    "onboarding_notes" TEXT,
    "wholesale_terms" JSONB,
    "needs_review" TEXT,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "client_subscriptions_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "subscription_packages" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subscription_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "source_quote_id" TEXT NOT NULL,
    "plan_code" TEXT NOT NULL,
    "feature_keys" JSONB NOT NULL DEFAULT '[]',
    "business_unit_limit" INTEGER,
    "billing_model" TEXT NOT NULL,
    "billing_period" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "recurring_total" DECIMAL NOT NULL,
    "wholesale_recurring" DECIMAL,
    "tax_rate" DECIMAL NOT NULL DEFAULT 0,
    "lines" JSONB NOT NULL,
    "effective_from" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscription_packages_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "client_subscriptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "subscription_earning_entitlements" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subscription_id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "policy_version_id" TEXT,
    "effective_from" DATETIME NOT NULL,
    "effective_to" DATETIME,
    "reason" TEXT,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "subscription_earning_entitlements_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "client_subscriptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "billing_model_transitions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "subscription_id" TEXT NOT NULL,
    "from_model" TEXT NOT NULL,
    "to_model" TEXT NOT NULL,
    "effective_at" DATETIME NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'scheduled',
    "reason" TEXT NOT NULL,
    "requested_by" TEXT NOT NULL,
    "applied_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "billing_model_transitions_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "client_subscriptions" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "provisioning_runs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "quote_id" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'running',
    "steps" JSONB NOT NULL,
    "owner_account_id" TEXT,
    "owner_username" TEXT,
    "owner_name" TEXT,
    "tenant_id" TEXT,
    "subscription_id" TEXT,
    "invoice_id" TEXT,
    "last_error" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "started_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    "completed_at" DATETIME
);

-- CreateTable
CREATE TABLE "client_invitations" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "subscription_id" TEXT,
    "account_id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "email" TEXT,
    "invited_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "platform_invoices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "idempotency_key" TEXT NOT NULL,
    "bill_to" TEXT NOT NULL,
    "tenant_id" TEXT,
    "partner_id" TEXT,
    "subscription_id" TEXT,
    "package_id" TEXT,
    "kind" TEXT NOT NULL,
    "billing_model" TEXT NOT NULL,
    "period_start" DATETIME,
    "period_end" DATETIME,
    "currency" TEXT NOT NULL,
    "recurring_amount" DECIMAL NOT NULL,
    "one_time_amount" DECIMAL NOT NULL,
    "discount_total" DECIMAL NOT NULL,
    "tax_amount" DECIMAL NOT NULL,
    "total" DECIMAL NOT NULL,
    "amount_paid" DECIMAL NOT NULL DEFAULT 0,
    "amount_refunded" DECIMAL NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL DEFAULT 'open',
    "issued_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "due_at" DATETIME NOT NULL,
    "paid_at" DATETIME,
    "voided_at" DATETIME,
    "void_reason" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "platform_invoice_lines" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoice_id" TEXT NOT NULL,
    "client_subscription_id" TEXT,
    "code" TEXT,
    "description" TEXT NOT NULL,
    "charge_type" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unit_price" DECIMAL NOT NULL,
    "discount_amount" DECIMAL NOT NULL,
    "amount" DECIMAL NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "platform_invoice_lines_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "platform_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "platform_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "invoice_id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'verified',
    "method" TEXT NOT NULL,
    "provider" TEXT,
    "provider_reference" TEXT,
    "idempotency_key" TEXT,
    "related_payment_id" TEXT,
    "received_at" DATETIME NOT NULL,
    "verified_at" DATETIME,
    "verified_by" TEXT,
    "notes" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "platform_payments_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "platform_invoices" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "platform_payment_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "provider" TEXT NOT NULL,
    "event_id" TEXT NOT NULL,
    "event_type" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "error" TEXT,
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" DATETIME
);

-- CreateTable
CREATE TABLE "commission_policies" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'active',
    "current_version_id" TEXT,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "commission_policy_versions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "policy_id" TEXT NOT NULL,
    "version" INTEGER NOT NULL,
    "rule_type" TEXT NOT NULL,
    "rate" DECIMAL,
    "fixed_amount" DECIMAL,
    "fixed_currency" TEXT,
    "eligibility" TEXT NOT NULL,
    "recurring_period_limit" INTEGER,
    "holding_days" INTEGER NOT NULL,
    "include_one_time_charges" BOOLEAN NOT NULL,
    "include_tax" BOOLEAN NOT NULL,
    "max_discount_percent" DECIMAL,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "commission_policy_versions_policy_id_fkey" FOREIGN KEY ("policy_id") REFERENCES "commission_policies" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "commission_entries" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partner_id" TEXT NOT NULL,
    "subscription_id" TEXT,
    "invoice_id" TEXT,
    "payment_id" TEXT,
    "client_name" TEXT,
    "source_key" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "available_at" DATETIME NOT NULL,
    "policy_version_id" TEXT,
    "breakdown" JSONB NOT NULL,
    "reason" TEXT,
    "reverses_entry_id" TEXT,
    "approved_by" TEXT,
    "approved_at" DATETIME,
    "payout_id" TEXT,
    "paid_at" DATETIME,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "commission_entries_payout_id_fkey" FOREIGN KEY ("payout_id") REFERENCES "partner_payouts" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "partner_payouts" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "number" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "currency" TEXT NOT NULL,
    "total" DECIMAL NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "method" TEXT,
    "reference" TEXT,
    "paid_at" DATETIME,
    "notes" TEXT,
    "created_by" TEXT NOT NULL,
    "paid_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "reseller_client_collections" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "partner_id" TEXT NOT NULL,
    "subscription_id" TEXT NOT NULL,
    "period_start" DATETIME,
    "amount" DECIMAL NOT NULL,
    "currency" TEXT NOT NULL,
    "received_at" DATETIME NOT NULL,
    "reference" TEXT,
    "reported_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "partner_program_settings" (
    "id" TEXT NOT NULL PRIMARY KEY DEFAULT 'default',
    "default_currency" TEXT NOT NULL DEFAULT 'PHP',
    "tax_rate" DECIMAL NOT NULL DEFAULT 0,
    "quote_validity_days" INTEGER NOT NULL DEFAULT 30,
    "invoice_due_days" INTEGER NOT NULL DEFAULT 7,
    "renewal_lead_days" INTEGER NOT NULL DEFAULT 7,
    "grace_period_days" INTEGER NOT NULL DEFAULT 7,
    "updated_by" TEXT,
    "updated_at" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "partner_audit_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actor_id" TEXT NOT NULL,
    "actor_name" TEXT,
    "actor_role" TEXT,
    "partner_id" TEXT,
    "tenant_id" TEXT,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "reason" TEXT,
    "before" JSONB,
    "after" JSONB,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "platform_number_counters" (
    "prefix" TEXT NOT NULL,
    "ymd" TEXT NOT NULL,
    "seq" INTEGER NOT NULL,

    PRIMARY KEY ("prefix", "ymd")
);

-- CreateTable
CREATE TABLE "platform_notifications" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recipient_account_id" TEXT NOT NULL,
    "category" TEXT NOT NULL DEFAULT 'partners',
    "event_type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "body" TEXT,
    "entity_type" TEXT,
    "entity_id" TEXT,
    "link_path" TEXT,
    "priority" TEXT NOT NULL DEFAULT 'normal',
    "read_at" DATETIME,
    "dismissed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "online_payment_configs" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "provider" TEXT NOT NULL DEFAULT 'paymongo',
    "methods" JSONB NOT NULL DEFAULT '[]',
    "credentials_enc" TEXT,
    "public_config" JSONB NOT NULL DEFAULT '{}',
    "webhook_token" TEXT NOT NULL,
    "last_event_at" DATETIME,
    "updated_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "online_payment_configs_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "online_payments" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "request_hash" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "livemode" BOOLEAN NOT NULL DEFAULT false,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "amount_cents" INTEGER NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'PHP',
    "breakdown" JSONB NOT NULL,
    "cart" JSONB NOT NULL,
    "store_legacy_id" TEXT NOT NULL,
    "customer_id" TEXT,
    "customer_name" TEXT,
    "customer_contact" JSONB,
    "channel" TEXT NOT NULL,
    "promotion" JSONB,
    "provider_refs" JSONB NOT NULL DEFAULT '{}',
    "provider_intent_id" TEXT,
    "provider_session_id" TEXT,
    "next_action" JSONB,
    "return_urls" JSONB NOT NULL DEFAULT '{}',
    "caller_metadata" JSONB NOT NULL DEFAULT '{}',
    "expires_at" DATETIME NOT NULL,
    "paid_at" DATETIME,
    "failed_at" DATETIME,
    "cancelled_at" DATETIME,
    "expired_at" DATETIME,
    "failure_reason" TEXT,
    "needs_review" BOOLEAN NOT NULL DEFAULT false,
    "review_reason" TEXT,
    "last_reconciled_at" DATETIME,
    "sale_status" TEXT NOT NULL DEFAULT 'NONE',
    "sale_attempts" INTEGER NOT NULL DEFAULT 0,
    "sale_last_attempt_at" DATETIME,
    "sale_error" TEXT,
    "sale_receipt_id" TEXT,
    "sale_receipt_number" TEXT,
    "sale_posted_at" DATETIME,
    "sale_notes" JSONB,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "online_payments_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "online_payment_events" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "provider_event_id" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "livemode" BOOLEAN NOT NULL DEFAULT false,
    "payload" JSONB NOT NULL,
    "payment_id" TEXT,
    "outcome" TEXT NOT NULL DEFAULT 'received',
    "received_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processed_at" DATETIME,
    CONSTRAINT "online_payment_events_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "guest_folios" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "source_system" TEXT NOT NULL DEFAULT 'booking',
    "external_booking_ref" TEXT NOT NULL,
    "integration_client_id" TEXT,
    "guest_name" TEXT NOT NULL,
    "room_label" TEXT,
    "check_in_at" DATETIME,
    "expected_check_out_at" DATETIME,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "opened_at" DATETIME,
    "closed_at" DATETIME,
    "created_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "guest_folios_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "guest_folio_charges" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "tenant_id" TEXT NOT NULL,
    "folio_id" TEXT NOT NULL,
    "sale_id" TEXT NOT NULL,
    "receipt_number" TEXT,
    "store_id" TEXT,
    "terminal_name" TEXT,
    "cashier_id" TEXT,
    "booked_amount" DECIMAL NOT NULL,
    "tax_rate" DECIMAL NOT NULL DEFAULT 0,
    "refunded_amount" DECIMAL NOT NULL DEFAULT 0,
    "lines" JSONB,
    "status" TEXT NOT NULL DEFAULT 'OPEN',
    "invoice_id" TEXT,
    "billed_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "guest_folio_charges_folio_id_fkey" FOREIGN KEY ("folio_id") REFERENCES "guest_folios" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "license_keys" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "key_id" TEXT NOT NULL,
    "tenant_id" TEXT NOT NULL,
    "signing_kid" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "token" TEXT NOT NULL,
    "plan" TEXT NOT NULL,
    "device_seats" INTEGER NOT NULL,
    "grace_days" INTEGER NOT NULL,
    "issued_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" DATETIME NOT NULL,
    "issued_by" TEXT NOT NULL,
    "supersedes_id" TEXT,
    "revoked_at" DATETIME,
    "revoked_by" TEXT,
    "revoke_reason" TEXT,
    CONSTRAINT "license_keys_tenant_id_fkey" FOREIGN KEY ("tenant_id") REFERENCES "tenants" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "license_keys_supersedes_id_fkey" FOREIGN KEY ("supersedes_id") REFERENCES "license_keys" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "tenants_legacy_mongo_id_key" ON "tenants"("legacy_mongo_id");

-- CreateIndex
CREATE INDEX "stores_tenant_id_type_idx" ON "stores"("tenant_id", "type");

-- CreateIndex
CREATE INDEX "stores_tenant_id_status_idx" ON "stores"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "stores_tenant_id_is_default_supply_location_idx" ON "stores"("tenant_id", "is_default_supply_location");

-- CreateIndex
CREATE INDEX "stores_tenant_id_business_unit_id_idx" ON "stores"("tenant_id", "business_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "stores_tenant_id_code_key" ON "stores"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "stores_tenant_id_legacy_mongo_id_key" ON "stores"("tenant_id", "legacy_mongo_id");

-- CreateIndex
CREATE INDEX "storage_locations_tenant_id_store_id_type_idx" ON "storage_locations"("tenant_id", "store_id", "type");

-- CreateIndex
CREATE INDEX "storage_locations_tenant_id_store_id_is_active_idx" ON "storage_locations"("tenant_id", "store_id", "is_active");

-- CreateIndex
CREATE INDEX "storage_locations_tenant_id_parent_location_id_idx" ON "storage_locations"("tenant_id", "parent_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_tenant_id_store_id_code_key" ON "storage_locations"("tenant_id", "store_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "storage_locations_tenant_id_barcode_key" ON "storage_locations"("tenant_id", "barcode");

-- CreateIndex
CREATE UNIQUE INDEX "business_categories_name_key" ON "business_categories"("name");

-- CreateIndex
CREATE INDEX "business_units_tenant_id_status_idx" ON "business_units"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "business_units_tenant_id_code_key" ON "business_units"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "users_legacy_mongo_id_key" ON "users"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "staff_memberships_tenant_id_user_id_key" ON "staff_memberships"("tenant_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "permissions_permission_key_key" ON "permissions"("permission_key");

-- CreateIndex
CREATE UNIQUE INDEX "roles_legacy_mongo_id_key" ON "roles"("legacy_mongo_id");

-- CreateIndex
CREATE INDEX "roles_tenant_id_is_active_idx" ON "roles"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "roles_tenant_id_code_key" ON "roles"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "staff_role_assignments_staff_membership_id_key" ON "staff_role_assignments"("staff_membership_id");

-- CreateIndex
CREATE UNIQUE INDEX "external_entity_mappings_tenant_id_provider_entity_type_external_entity_id_key" ON "external_entity_mappings"("tenant_id", "provider", "entity_type", "external_entity_id");

-- CreateIndex
CREATE INDEX "outbox_events_status_available_at_idx" ON "outbox_events"("status", "available_at");

-- CreateIndex
CREATE UNIQUE INDEX "stock_balances_tenant_id_store_id_item_id_variant_id_key" ON "stock_balances"("tenant_id", "store_id", "item_id", "variant_id");

-- CreateIndex
CREATE INDEX "quarantine_records_tenant_id_store_id_status_idx" ON "quarantine_records"("tenant_id", "store_id", "status");

-- CreateIndex
CREATE INDEX "quarantine_records_tenant_id_item_id_variant_id_status_idx" ON "quarantine_records"("tenant_id", "item_id", "variant_id", "status");

-- CreateIndex
CREATE INDEX "quarantine_records_tenant_id_source_type_source_id_idx" ON "quarantine_records"("tenant_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "quarantine_records_tenant_id_created_at_idx" ON "quarantine_records"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "putaway_tasks_tenant_id_store_id_status_idx" ON "putaway_tasks"("tenant_id", "store_id", "status");

-- CreateIndex
CREATE INDEX "putaway_tasks_tenant_id_created_at_idx" ON "putaway_tasks"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "putaway_tasks_tenant_id_task_number_key" ON "putaway_tasks"("tenant_id", "task_number");

-- CreateIndex
CREATE INDEX "putaway_task_lines_tenant_id_task_id_idx" ON "putaway_task_lines"("tenant_id", "task_id");

-- CreateIndex
CREATE INDEX "putaway_task_lines_tenant_id_purchase_receipt_item_id_idx" ON "putaway_task_lines"("tenant_id", "purchase_receipt_item_id");

-- CreateIndex
CREATE INDEX "item_location_assignments_tenant_id_store_id_item_id_variant_id_expiry_date_idx" ON "item_location_assignments"("tenant_id", "store_id", "item_id", "variant_id", "expiry_date");

-- CreateIndex
CREATE INDEX "item_location_assignments_tenant_id_storage_location_id_idx" ON "item_location_assignments"("tenant_id", "storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_transactions_legacy_mongo_id_key" ON "inventory_transactions"("legacy_mongo_id");

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_item_id_variant_id_created_at_idx" ON "inventory_transactions"("tenant_id", "item_id", "variant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_source_id_idx" ON "inventory_transactions"("tenant_id", "source_id");

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_reversal_of_source_id_idx" ON "inventory_transactions"("tenant_id", "reversal_of_source_id");

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_occurred_at_idx" ON "inventory_transactions"("tenant_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_store_id_occurred_at_idx" ON "inventory_transactions"("tenant_id", "store_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_transaction_type_occurred_at_idx" ON "inventory_transactions"("tenant_id", "transaction_type", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_actor_id_occurred_at_idx" ON "inventory_transactions"("tenant_id", "actor_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_store_id_item_id_variant_id_occurred_at_idx" ON "inventory_transactions"("tenant_id", "store_id", "item_id", "variant_id", "occurred_at");

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_disposition_occurred_at_idx" ON "inventory_transactions"("tenant_id", "disposition", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_movement_class_occurred_at_idx" ON "inventory_transactions"("tenant_id", "movement_class", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "inventory_transactions_tenant_id_movement_group_occurred_at_idx" ON "inventory_transactions"("tenant_id", "movement_group", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_status_idx" ON "fulfillments"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_sales_order_id_idx" ON "fulfillments"("tenant_id", "sales_order_id");

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_transfer_order_id_idx" ON "fulfillments"("tenant_id", "transfer_order_id");

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_warehouse_store_id_idx" ON "fulfillments"("tenant_id", "warehouse_store_id");

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_promised_date_idx" ON "fulfillments"("tenant_id", "promised_date");

-- CreateIndex
CREATE INDEX "fulfillments_tenant_id_created_at_idx" ON "fulfillments"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "fulfillments_tenant_id_fulfillment_number_key" ON "fulfillments"("tenant_id", "fulfillment_number");

-- CreateIndex
CREATE INDEX "fulfillment_lines_tenant_id_fulfillment_id_idx" ON "fulfillment_lines"("tenant_id", "fulfillment_id");

-- CreateIndex
CREATE INDEX "fulfillment_lines_tenant_id_item_id_variant_id_idx" ON "fulfillment_lines"("tenant_id", "item_id", "variant_id");

-- CreateIndex
CREATE INDEX "fulfillment_lines_tenant_id_status_idx" ON "fulfillment_lines"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "fulfillment_lines_tenant_id_storage_location_id_idx" ON "fulfillment_lines"("tenant_id", "storage_location_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_tenant_id_store_id_item_id_variant_id_status_idx" ON "inventory_reservations"("tenant_id", "store_id", "item_id", "variant_id", "status");

-- CreateIndex
CREATE INDEX "inventory_reservations_tenant_id_source_type_source_id_idx" ON "inventory_reservations"("tenant_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "inventory_reservations_tenant_id_status_idx" ON "inventory_reservations"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "inventory_reservations_tenant_id_storage_location_id_idx" ON "inventory_reservations"("tenant_id", "storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_reservations_source_line_id_idempotency_key_key" ON "inventory_reservations"("source_line_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "fulfillment_packages_tenant_id_fulfillment_id_idx" ON "fulfillment_packages"("tenant_id", "fulfillment_id");

-- CreateIndex
CREATE INDEX "fulfillment_packages_tenant_id_status_idx" ON "fulfillment_packages"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "fulfillment_packages_tenant_id_storage_location_id_idx" ON "fulfillment_packages"("tenant_id", "storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "fulfillment_packages_tenant_id_package_number_key" ON "fulfillment_packages"("tenant_id", "package_number");

-- CreateIndex
CREATE UNIQUE INDEX "fulfillment_packages_tenant_id_barcode_value_key" ON "fulfillment_packages"("tenant_id", "barcode_value");

-- CreateIndex
CREATE INDEX "fulfillment_package_items_tenant_id_package_id_idx" ON "fulfillment_package_items"("tenant_id", "package_id");

-- CreateIndex
CREATE INDEX "fulfillment_package_items_tenant_id_fulfillment_line_id_idx" ON "fulfillment_package_items"("tenant_id", "fulfillment_line_id");

-- CreateIndex
CREATE INDEX "inventory_valuation_snapshots_tenant_id_snapshot_date_idx" ON "inventory_valuation_snapshots"("tenant_id", "snapshot_date");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_valuation_snapshots_tenant_id_store_id_snapshot_date_key" ON "inventory_valuation_snapshots"("tenant_id", "store_id", "snapshot_date");

-- CreateIndex
CREATE INDEX "inventory_valuation_snapshot_items_snapshot_id_idx" ON "inventory_valuation_snapshot_items"("snapshot_id");

-- CreateIndex
CREATE INDEX "inventory_valuation_snapshot_items_tenant_id_store_id_category_id_idx" ON "inventory_valuation_snapshot_items"("tenant_id", "store_id", "category_id");

-- CreateIndex
CREATE INDEX "inventory_valuation_snapshot_items_snapshot_id_item_id_variant_id_idx" ON "inventory_valuation_snapshot_items"("snapshot_id", "item_id", "variant_id");

-- CreateIndex
CREATE INDEX "forecast_runs_tenant_id_status_horizon_end_idx" ON "forecast_runs"("tenant_id", "status", "horizon_end");

-- CreateIndex
CREATE UNIQUE INDEX "forecast_runs_tenant_id_run_date_key" ON "forecast_runs"("tenant_id", "run_date");

-- CreateIndex
CREATE INDEX "forecast_run_items_run_id_idx" ON "forecast_run_items"("run_id");

-- CreateIndex
CREATE INDEX "forecast_run_items_tenant_id_store_id_idx" ON "forecast_run_items"("tenant_id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_legacy_mongo_id_key" ON "inventory_counts"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_share_token_key" ON "inventory_counts"("share_token");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_counts_tenant_id_count_number_key" ON "inventory_counts"("tenant_id", "count_number");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_count_items_legacy_mongo_id_key" ON "inventory_count_items"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "inventory_count_items_inventory_count_id_item_id_variant_id_key" ON "inventory_count_items"("inventory_count_id", "item_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_legacy_mongo_id_key" ON "stock_adjustments"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustments_tenant_id_adjustment_number_key" ON "stock_adjustments"("tenant_id", "adjustment_number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_items_legacy_mongo_id_key" ON "stock_adjustment_items"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_items_stock_adjustment_id_item_id_variant_id_key" ON "stock_adjustment_items"("stock_adjustment_id", "item_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_reasons_legacy_mongo_id_key" ON "stock_adjustment_reasons"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "stock_adjustment_reasons_tenant_id_code_key" ON "stock_adjustment_reasons"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "sales_legacy_mongo_id_key" ON "sales"("legacy_mongo_id");

-- CreateIndex
CREATE INDEX "sale_items_sale_id_idx" ON "sale_items"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "sale_refunds_legacy_mongo_id_key" ON "sale_refunds"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_legacy_mongo_id_key" ON "customers"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "discounts_legacy_mongo_id_key" ON "discounts"("legacy_mongo_id");

-- CreateIndex
CREATE UNIQUE INDEX "receipts_legacy_mongo_id_key" ON "receipts"("legacy_mongo_id");

-- CreateIndex
CREATE INDEX "receipts_tenant_id_local_created_at_idx" ON "receipts"("tenant_id", "local_created_at");

-- CreateIndex
CREATE INDEX "receipts_tenant_id_store_id_idx" ON "receipts"("tenant_id", "store_id");

-- CreateIndex
CREATE INDEX "receipts_tenant_id_order_id_idx" ON "receipts"("tenant_id", "order_id");

-- CreateIndex
CREATE INDEX "receipts_tenant_id_receipt_number_idx" ON "receipts"("tenant_id", "receipt_number");

-- CreateIndex
CREATE UNIQUE INDEX "variant_costs_tenant_id_key_key" ON "variant_costs"("tenant_id", "key");

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_status_idx" ON "transfer_orders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_created_at_idx" ON "transfer_orders"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_source_store_id_status_idx" ON "transfer_orders"("tenant_id", "source_store_id", "status");

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_destination_store_id_status_idx" ON "transfer_orders"("tenant_id", "destination_store_id", "status");

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_transfer_date_idx" ON "transfer_orders"("tenant_id", "transfer_date");

-- CreateIndex
CREATE INDEX "transfer_orders_tenant_id_expected_arrival_date_idx" ON "transfer_orders"("tenant_id", "expected_arrival_date");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_orders_tenant_id_transfer_number_key" ON "transfer_orders"("tenant_id", "transfer_number");

-- CreateIndex
CREATE INDEX "transfer_order_items_tenant_id_item_id_variant_id_idx" ON "transfer_order_items"("tenant_id", "item_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_order_items_transfer_order_id_item_id_variant_id_key" ON "transfer_order_items"("transfer_order_id", "item_id", "variant_id");

-- CreateIndex
CREATE INDEX "transfer_dispatches_tenant_id_transfer_order_id_idx" ON "transfer_dispatches"("tenant_id", "transfer_order_id");

-- CreateIndex
CREATE INDEX "transfer_dispatches_tenant_id_source_store_id_dispatched_at_idx" ON "transfer_dispatches"("tenant_id", "source_store_id", "dispatched_at");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_dispatches_transfer_order_id_idempotency_key_key" ON "transfer_dispatches"("transfer_order_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_dispatches_tenant_id_dispatch_number_key" ON "transfer_dispatches"("tenant_id", "dispatch_number");

-- CreateIndex
CREATE INDEX "transfer_dispatch_items_tenant_id_transfer_dispatch_id_idx" ON "transfer_dispatch_items"("tenant_id", "transfer_dispatch_id");

-- CreateIndex
CREATE INDEX "transfer_receipts_tenant_id_transfer_order_id_idx" ON "transfer_receipts"("tenant_id", "transfer_order_id");

-- CreateIndex
CREATE INDEX "transfer_receipts_tenant_id_destination_store_id_received_at_idx" ON "transfer_receipts"("tenant_id", "destination_store_id", "received_at");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_receipts_transfer_order_id_idempotency_key_key" ON "transfer_receipts"("transfer_order_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_receipts_tenant_id_receipt_number_key" ON "transfer_receipts"("tenant_id", "receipt_number");

-- CreateIndex
CREATE INDEX "transfer_receipt_items_tenant_id_transfer_receipt_id_idx" ON "transfer_receipt_items"("tenant_id", "transfer_receipt_id");

-- CreateIndex
CREATE INDEX "transfer_discrepancies_tenant_id_transfer_order_id_idx" ON "transfer_discrepancies"("tenant_id", "transfer_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "transfer_number_counters_tenant_id_ymd_prefix_key" ON "transfer_number_counters"("tenant_id", "ymd", "prefix");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_status_idx" ON "job_orders"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_customer_id_idx" ON "job_orders"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_store_id_status_idx" ON "job_orders"("tenant_id", "store_id", "status");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_target_completion_date_idx" ON "job_orders"("tenant_id", "target_completion_date");

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_created_at_idx" ON "job_orders"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "job_orders_tenant_id_job_type_id_idx" ON "job_orders"("tenant_id", "job_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_orders_tenant_id_job_order_number_key" ON "job_orders"("tenant_id", "job_order_number");

-- CreateIndex
CREATE INDEX "job_order_types_tenant_id_business_unit_id_idx" ON "job_order_types"("tenant_id", "business_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_types_tenant_id_name_key" ON "job_order_types"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "job_order_tasks_tenant_id_job_order_id_idx" ON "job_order_tasks"("tenant_id", "job_order_id");

-- CreateIndex
CREATE INDEX "job_order_assignments_tenant_id_job_order_id_idx" ON "job_order_assignments"("tenant_id", "job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_assignments_job_order_id_staff_id_key" ON "job_order_assignments"("job_order_id", "staff_id");

-- CreateIndex
CREATE INDEX "job_order_materials_tenant_id_job_order_id_idx" ON "job_order_materials"("tenant_id", "job_order_id");

-- CreateIndex
CREATE INDEX "job_order_materials_tenant_id_item_id_variant_id_idx" ON "job_order_materials"("tenant_id", "item_id", "variant_id");

-- CreateIndex
CREATE INDEX "job_order_material_return_requests_tenant_id_status_idx" ON "job_order_material_return_requests"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "job_order_material_return_requests_tenant_id_job_order_id_idx" ON "job_order_material_return_requests"("tenant_id", "job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_material_return_requests_job_order_material_id_idempotency_key_key" ON "job_order_material_return_requests"("job_order_material_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "job_order_material_transactions_tenant_id_job_order_material_id_idx" ON "job_order_material_transactions"("tenant_id", "job_order_material_id");

-- CreateIndex
CREATE INDEX "job_order_material_transactions_tenant_id_storage_location_id_idx" ON "job_order_material_transactions"("tenant_id", "storage_location_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_material_transactions_job_order_material_id_idempotency_key_key" ON "job_order_material_transactions"("job_order_material_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "job_order_labor_entries_tenant_id_job_order_id_idx" ON "job_order_labor_entries"("tenant_id", "job_order_id");

-- CreateIndex
CREATE INDEX "job_order_labor_entries_tenant_id_staff_id_work_date_idx" ON "job_order_labor_entries"("tenant_id", "staff_id", "work_date");

-- CreateIndex
CREATE INDEX "job_order_cost_entries_tenant_id_job_order_id_idx" ON "job_order_cost_entries"("tenant_id", "job_order_id");

-- CreateIndex
CREATE INDEX "job_order_cost_categories_tenant_id_business_unit_id_idx" ON "job_order_cost_categories"("tenant_id", "business_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_cost_categories_tenant_id_name_key" ON "job_order_cost_categories"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "labor_rates_tenant_id_staff_id_effective_from_idx" ON "labor_rates"("tenant_id", "staff_id", "effective_from");

-- CreateIndex
CREATE INDEX "labor_rates_tenant_id_business_unit_id_idx" ON "labor_rates"("tenant_id", "business_unit_id");

-- CreateIndex
CREATE INDEX "job_order_status_history_tenant_id_job_order_id_created_at_idx" ON "job_order_status_history"("tenant_id", "job_order_id", "created_at");

-- CreateIndex
CREATE INDEX "job_order_profitability_snapshots_tenant_id_job_order_id_created_at_idx" ON "job_order_profitability_snapshots"("tenant_id", "job_order_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_completions_job_order_id_idempotency_key_key" ON "job_order_completions"("job_order_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "job_order_attachments_tenant_id_job_order_id_idx" ON "job_order_attachments"("tenant_id", "job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_invoices_job_order_id_key" ON "job_order_invoices"("job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_invoices_tenant_id_invoice_number_key" ON "job_order_invoices"("tenant_id", "invoice_number");

-- CreateIndex
CREATE INDEX "job_order_payments_tenant_id_job_order_id_idx" ON "job_order_payments"("tenant_id", "job_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_payments_invoice_id_idempotency_key_key" ON "job_order_payments"("invoice_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "job_order_templates_tenant_id_idx" ON "job_order_templates"("tenant_id");

-- CreateIndex
CREATE INDEX "job_order_templates_tenant_id_business_unit_id_idx" ON "job_order_templates"("tenant_id", "business_unit_id");

-- CreateIndex
CREATE UNIQUE INDEX "job_order_templates_tenant_id_name_key" ON "job_order_templates"("tenant_id", "name");

-- CreateIndex
CREATE INDEX "job_order_template_tasks_tenant_id_template_id_idx" ON "job_order_template_tasks"("tenant_id", "template_id");

-- CreateIndex
CREATE INDEX "job_order_template_materials_tenant_id_template_id_idx" ON "job_order_template_materials"("tenant_id", "template_id");

-- CreateIndex
CREATE INDEX "job_order_template_cost_entries_tenant_id_template_id_idx" ON "job_order_template_cost_entries"("tenant_id", "template_id");

-- CreateIndex
CREATE INDEX "loyalty_campaigns_tenant_id_status_idx" ON "loyalty_campaigns"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "loyalty_campaigns_tenant_id_is_template_idx" ON "loyalty_campaigns"("tenant_id", "is_template");

-- CreateIndex
CREATE INDEX "loyalty_campaigns_tenant_id_start_at_end_at_idx" ON "loyalty_campaigns"("tenant_id", "start_at", "end_at");

-- CreateIndex
CREATE INDEX "loyalty_campaigns_tenant_id_campaign_type_idx" ON "loyalty_campaigns"("tenant_id", "campaign_type");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_campaign_locations_campaign_id_store_id_key" ON "loyalty_campaign_locations"("campaign_id", "store_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_winner_positions_campaign_id_position_key" ON "loyalty_winner_positions"("campaign_id", "position");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_tenant_id_campaign_id_customer_id_idx" ON "loyalty_ledger_entries"("tenant_id", "campaign_id", "customer_id");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_campaign_id_business_date_idx" ON "loyalty_ledger_entries"("campaign_id", "business_date");

-- CreateIndex
CREATE INDEX "loyalty_ledger_entries_sale_id_idx" ON "loyalty_ledger_entries"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_ledger_entries_campaign_id_idempotency_key_entry_type_key" ON "loyalty_ledger_entries"("campaign_id", "idempotency_key", "entry_type");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_daily_progress_campaign_id_customer_id_business_date_key" ON "loyalty_daily_progress"("campaign_id", "customer_id", "business_date");

-- CreateIndex
CREATE INDEX "loyalty_customer_balances_campaign_id_campaign_score_idx" ON "loyalty_customer_balances"("campaign_id", "campaign_score");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_customer_balances_campaign_id_customer_id_key" ON "loyalty_customer_balances"("campaign_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_rewards_campaign_id_position_key" ON "loyalty_rewards"("campaign_id", "position");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_redemptions_sale_id_key" ON "loyalty_redemptions"("sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_leaderboard_snapshots_campaign_id_key" ON "loyalty_leaderboard_snapshots"("campaign_id");

-- CreateIndex
CREATE INDEX "loyalty_leaderboard_snapshot_entries_snapshot_id_rank_idx" ON "loyalty_leaderboard_snapshot_entries"("snapshot_id", "rank");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_leaderboard_snapshot_entries_snapshot_id_customer_id_key" ON "loyalty_leaderboard_snapshot_entries"("snapshot_id", "customer_id");

-- CreateIndex
CREATE INDEX "loyalty_exceptions_tenant_id_resolved_idx" ON "loyalty_exceptions"("tenant_id", "resolved");

-- CreateIndex
CREATE INDEX "loyalty_birthday_awards_tenant_id_customer_id_idx" ON "loyalty_birthday_awards"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "loyalty_birthday_awards_tenant_id_voucher_status_idx" ON "loyalty_birthday_awards"("tenant_id", "voucher_status");

-- CreateIndex
CREATE UNIQUE INDEX "loyalty_birthday_awards_campaign_id_customer_id_award_year_key" ON "loyalty_birthday_awards"("campaign_id", "customer_id", "award_year");

-- CreateIndex
CREATE INDEX "departments_tenant_id_is_active_idx" ON "departments"("tenant_id", "is_active");

-- CreateIndex
CREATE INDEX "departments_tenant_id_parent_department_id_idx" ON "departments"("tenant_id", "parent_department_id");

-- CreateIndex
CREATE UNIQUE INDEX "departments_tenant_id_code_key" ON "departments"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "department_members_tenant_id_staff_id_idx" ON "department_members"("tenant_id", "staff_id");

-- CreateIndex
CREATE INDEX "department_members_tenant_id_department_id_is_head_idx" ON "department_members"("tenant_id", "department_id", "is_head");

-- CreateIndex
CREATE UNIQUE INDEX "department_members_department_id_staff_id_key" ON "department_members"("department_id", "staff_id");

-- CreateIndex
CREATE INDEX "procurement_categories_tenant_id_is_active_idx" ON "procurement_categories"("tenant_id", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_categories_tenant_id_code_key" ON "procurement_categories"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_settings_tenant_id_key" ON "procurement_settings"("tenant_id");

-- CreateIndex
CREATE INDEX "approval_workflows_tenant_id_entity_type_is_active_idx" ON "approval_workflows"("tenant_id", "entity_type", "is_active");

-- CreateIndex
CREATE INDEX "approval_workflows_tenant_id_priority_idx" ON "approval_workflows"("tenant_id", "priority");

-- CreateIndex
CREATE INDEX "approval_workflow_steps_tenant_id_workflow_id_idx" ON "approval_workflow_steps"("tenant_id", "workflow_id");

-- CreateIndex
CREATE UNIQUE INDEX "approval_workflow_steps_workflow_id_step_order_key" ON "approval_workflow_steps"("workflow_id", "step_order");

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_entity_type_entity_id_idx" ON "approval_requests"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_status_idx" ON "approval_requests"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "approval_requests_tenant_id_requested_by_idx" ON "approval_requests"("tenant_id", "requested_by");

-- CreateIndex
CREATE INDEX "approval_steps_tenant_id_status_idx" ON "approval_steps"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "approval_steps_tenant_id_resolved_approver_id_status_idx" ON "approval_steps"("tenant_id", "resolved_approver_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "approval_steps_approval_request_id_step_order_key" ON "approval_steps"("approval_request_id", "step_order");

-- CreateIndex
CREATE INDEX "purchase_requisitions_tenant_id_status_idx" ON "purchase_requisitions"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "purchase_requisitions_tenant_id_department_id_status_idx" ON "purchase_requisitions"("tenant_id", "department_id", "status");

-- CreateIndex
CREATE INDEX "purchase_requisitions_tenant_id_requested_by_status_idx" ON "purchase_requisitions"("tenant_id", "requested_by", "status");

-- CreateIndex
CREATE INDEX "purchase_requisitions_tenant_id_created_at_idx" ON "purchase_requisitions"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "purchase_requisitions_tenant_id_required_date_idx" ON "purchase_requisitions"("tenant_id", "required_date");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_requisitions_tenant_id_requisition_number_key" ON "purchase_requisitions"("tenant_id", "requisition_number");

-- CreateIndex
CREATE INDEX "purchase_requisition_items_tenant_id_requisition_id_idx" ON "purchase_requisition_items"("tenant_id", "requisition_id");

-- CreateIndex
CREATE INDEX "purchase_requisition_items_tenant_id_item_id_variant_id_idx" ON "purchase_requisition_items"("tenant_id", "item_id", "variant_id");

-- CreateIndex
CREATE UNIQUE INDEX "procurement_events_seq_key" ON "procurement_events"("seq");

-- CreateIndex
CREATE INDEX "procurement_events_tenant_id_entity_type_entity_id_occurred_at_idx" ON "procurement_events"("tenant_id", "entity_type", "entity_id", "occurred_at");

-- CreateIndex
CREATE INDEX "procurement_events_tenant_id_occurred_at_idx" ON "procurement_events"("tenant_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "procurement_events_tenant_id_event_type_idx" ON "procurement_events"("tenant_id", "event_type");

-- CreateIndex
CREATE INDEX "attachments_tenant_id_entity_type_entity_id_idx" ON "attachments"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "attachments_tenant_id_created_at_idx" ON "attachments"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_tenant_id_recipient_staff_id_read_at_idx" ON "notifications"("tenant_id", "recipient_staff_id", "read_at");

-- CreateIndex
CREATE INDEX "notifications_tenant_id_recipient_staff_id_created_at_idx" ON "notifications"("tenant_id", "recipient_staff_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "rfqs_tenant_id_status_idx" ON "rfqs"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "rfqs_tenant_id_created_at_idx" ON "rfqs"("tenant_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "rfqs_tenant_id_submission_deadline_idx" ON "rfqs"("tenant_id", "submission_deadline");

-- CreateIndex
CREATE UNIQUE INDEX "rfqs_tenant_id_rfq_number_key" ON "rfqs"("tenant_id", "rfq_number");

-- CreateIndex
CREATE INDEX "rfq_requisitions_tenant_id_requisition_id_idx" ON "rfq_requisitions"("tenant_id", "requisition_id");

-- CreateIndex
CREATE UNIQUE INDEX "rfq_requisitions_rfq_id_requisition_id_key" ON "rfq_requisitions"("rfq_id", "requisition_id");

-- CreateIndex
CREATE INDEX "rfq_items_tenant_id_rfq_id_idx" ON "rfq_items"("tenant_id", "rfq_id");

-- CreateIndex
CREATE INDEX "rfq_invitations_tenant_id_supplier_id_idx" ON "rfq_invitations"("tenant_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "rfq_invitations_rfq_id_supplier_id_key" ON "rfq_invitations"("rfq_id", "supplier_id");

-- CreateIndex
CREATE INDEX "supplier_quotations_tenant_id_rfq_id_status_idx" ON "supplier_quotations"("tenant_id", "rfq_id", "status");

-- CreateIndex
CREATE INDEX "supplier_quotations_tenant_id_supplier_id_idx" ON "supplier_quotations"("tenant_id", "supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_quotations_tenant_id_quotation_number_key" ON "supplier_quotations"("tenant_id", "quotation_number");

-- CreateIndex
CREATE INDEX "supplier_quotation_items_tenant_id_quotation_id_idx" ON "supplier_quotation_items"("tenant_id", "quotation_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_quotation_items_quotation_id_rfq_item_id_key" ON "supplier_quotation_items"("quotation_id", "rfq_item_id");

-- CreateIndex
CREATE INDEX "quotation_evaluation_criteria_tenant_id_rfq_id_idx" ON "quotation_evaluation_criteria"("tenant_id", "rfq_id");

-- CreateIndex
CREATE INDEX "quotation_evaluation_scores_tenant_id_quotation_id_idx" ON "quotation_evaluation_scores"("tenant_id", "quotation_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotation_evaluation_scores_quotation_id_criterion_id_key" ON "quotation_evaluation_scores"("quotation_id", "criterion_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_tenant_id_purchase_order_id_idx" ON "supplier_invoices"("tenant_id", "purchase_order_id");

-- CreateIndex
CREATE INDEX "supplier_invoices_tenant_id_status_idx" ON "supplier_invoices"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_tenant_id_invoice_number_key" ON "supplier_invoices"("tenant_id", "invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_invoices_tenant_id_supplier_id_supplier_invoice_number_key" ON "supplier_invoices"("tenant_id", "supplier_id", "supplier_invoice_number");

-- CreateIndex
CREATE INDEX "supplier_invoice_items_tenant_id_invoice_id_idx" ON "supplier_invoice_items"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "invoice_discrepancies_tenant_id_invoice_id_idx" ON "invoice_discrepancies"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "three_way_matches_tenant_id_invoice_id_run_at_idx" ON "three_way_matches"("tenant_id", "invoice_id", "run_at");

-- CreateIndex
CREATE INDEX "three_way_match_lines_tenant_id_match_id_idx" ON "three_way_match_lines"("tenant_id", "match_id");

-- CreateIndex
CREATE INDEX "budgets_tenant_id_department_id_status_idx" ON "budgets"("tenant_id", "department_id", "status");

-- CreateIndex
CREATE INDEX "budgets_tenant_id_period_start_period_end_idx" ON "budgets"("tenant_id", "period_start", "period_end");

-- CreateIndex
CREATE INDEX "budget_transactions_tenant_id_budget_id_occurred_at_idx" ON "budget_transactions"("tenant_id", "budget_id", "occurred_at");

-- CreateIndex
CREATE INDEX "budget_transactions_tenant_id_source_type_source_id_idx" ON "budget_transactions"("tenant_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "purchase_returns_tenant_id_purchase_order_id_idx" ON "purchase_returns"("tenant_id", "purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_returns_tenant_id_status_idx" ON "purchase_returns"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_returns_tenant_id_return_number_key" ON "purchase_returns"("tenant_id", "return_number");

-- CreateIndex
CREATE INDEX "purchase_return_items_tenant_id_return_id_idx" ON "purchase_return_items"("tenant_id", "return_id");

-- CreateIndex
CREATE INDEX "purchase_return_items_quarantine_record_id_idx" ON "purchase_return_items"("quarantine_record_id");

-- CreateIndex
CREATE INDEX "supplier_credit_notes_tenant_id_supplier_id_status_idx" ON "supplier_credit_notes"("tenant_id", "supplier_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_credit_notes_tenant_id_credit_number_key" ON "supplier_credit_notes"("tenant_id", "credit_number");

-- CreateIndex
CREATE INDEX "supplier_credit_applications_tenant_id_credit_note_id_idx" ON "supplier_credit_applications"("tenant_id", "credit_note_id");

-- CreateIndex
CREATE INDEX "supplier_credit_applications_tenant_id_supplier_invoice_id_idx" ON "supplier_credit_applications"("tenant_id", "supplier_invoice_id");

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_supplier_id_status_idx" ON "supplier_payments"("tenant_id", "supplier_id", "status");

-- CreateIndex
CREATE INDEX "supplier_payments_tenant_id_payment_date_idx" ON "supplier_payments"("tenant_id", "payment_date");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_payment_number_key" ON "supplier_payments"("tenant_id", "payment_number");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_tenant_id_idempotency_key_key" ON "supplier_payments"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "supplier_payment_allocations_tenant_id_payment_id_idx" ON "supplier_payment_allocations"("tenant_id", "payment_id");

-- CreateIndex
CREATE INDEX "supplier_payment_allocations_tenant_id_supplier_invoice_id_idx" ON "supplier_payment_allocations"("tenant_id", "supplier_invoice_id");

-- CreateIndex
CREATE INDEX "supplier_performance_snapshots_tenant_id_supplier_id_computed_at_idx" ON "supplier_performance_snapshots"("tenant_id", "supplier_id", "computed_at");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_scoring_weights_tenant_id_key" ON "supplier_scoring_weights"("tenant_id");

-- CreateIndex
CREATE INDEX "accounting_accounts_tenant_id_account_type_idx" ON "accounting_accounts"("tenant_id", "account_type");

-- CreateIndex
CREATE INDEX "accounting_accounts_tenant_id_parent_account_id_idx" ON "accounting_accounts"("tenant_id", "parent_account_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_accounts_tenant_id_account_code_key" ON "accounting_accounts"("tenant_id", "account_code");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_reversal_of_journal_entry_id_key" ON "journal_entries"("reversal_of_journal_entry_id");

-- CreateIndex
CREATE INDEX "journal_entries_tenant_id_transaction_date_idx" ON "journal_entries"("tenant_id", "transaction_date");

-- CreateIndex
CREATE INDEX "journal_entries_tenant_id_status_idx" ON "journal_entries"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "journal_entries_tenant_id_business_unit_id_transaction_date_idx" ON "journal_entries"("tenant_id", "business_unit_id", "transaction_date");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_tenant_id_journal_number_key" ON "journal_entries"("tenant_id", "journal_number");

-- CreateIndex
CREATE UNIQUE INDEX "journal_entries_tenant_id_source_type_source_id_key" ON "journal_entries"("tenant_id", "source_type", "source_id");

-- CreateIndex
CREATE INDEX "journal_entry_lines_journal_entry_id_idx" ON "journal_entry_lines"("journal_entry_id");

-- CreateIndex
CREATE INDEX "journal_entry_lines_account_id_idx" ON "journal_entry_lines"("account_id");

-- CreateIndex
CREATE INDEX "accounting_posting_rules_tenant_id_event_type_idx" ON "accounting_posting_rules"("tenant_id", "event_type");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_expenses_journal_entry_id_key" ON "accounting_expenses"("journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_expenses_tenant_id_expense_number_key" ON "accounting_expenses"("tenant_id", "expense_number");

-- CreateIndex
CREATE INDEX "accounting_failed_events_tenant_id_resolved_idx" ON "accounting_failed_events"("tenant_id", "resolved");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_settings_tenant_id_key" ON "accounting_settings"("tenant_id");

-- CreateIndex
CREATE INDEX "accounting_bank_statements_tenant_id_account_id_idx" ON "accounting_bank_statements"("tenant_id", "account_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_bank_statement_lines_matched_journal_entry_line_id_key" ON "accounting_bank_statement_lines"("matched_journal_entry_line_id");

-- CreateIndex
CREATE INDEX "accounting_bank_statement_lines_statement_id_idx" ON "accounting_bank_statement_lines"("statement_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_fixed_assets_disposal_journal_entry_id_key" ON "accounting_fixed_assets"("disposal_journal_entry_id");

-- CreateIndex
CREATE INDEX "accounting_fixed_assets_tenant_id_status_idx" ON "accounting_fixed_assets"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_fixed_assets_tenant_id_asset_number_key" ON "accounting_fixed_assets"("tenant_id", "asset_number");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_depreciation_entries_journal_entry_id_key" ON "accounting_depreciation_entries"("journal_entry_id");

-- CreateIndex
CREATE UNIQUE INDEX "accounting_depreciation_entries_tenant_id_fixed_asset_id_period_month_key" ON "accounting_depreciation_entries"("tenant_id", "fixed_asset_id", "period_month");

-- CreateIndex
CREATE UNIQUE INDEX "ar_tax_codes_tenant_id_code_key" ON "ar_tax_codes"("tenant_id", "code");

-- CreateIndex
CREATE INDEX "ar_revenue_account_mappings_tenant_id_classification_idx" ON "ar_revenue_account_mappings"("tenant_id", "classification");

-- CreateIndex
CREATE UNIQUE INDEX "ar_invoices_source_proforma_id_key" ON "ar_invoices"("source_proforma_id");

-- CreateIndex
CREATE UNIQUE INDEX "ar_invoices_converted_to_invoice_id_key" ON "ar_invoices"("converted_to_invoice_id");

-- CreateIndex
CREATE INDEX "ar_invoices_tenant_id_status_idx" ON "ar_invoices"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "ar_invoices_tenant_id_customer_id_idx" ON "ar_invoices"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "ar_invoices_tenant_id_invoice_type_status_idx" ON "ar_invoices"("tenant_id", "invoice_type", "status");

-- CreateIndex
CREATE INDEX "ar_invoices_tenant_id_booking_reference_idx" ON "ar_invoices"("tenant_id", "booking_reference");

-- CreateIndex
CREATE INDEX "ar_invoices_tenant_id_template_id_idx" ON "ar_invoices"("tenant_id", "template_id");

-- CreateIndex
CREATE UNIQUE INDEX "ar_invoices_tenant_id_invoice_number_key" ON "ar_invoices"("tenant_id", "invoice_number");

-- CreateIndex
CREATE UNIQUE INDEX "ar_invoices_tenant_id_source_system_source_reference_invoice_type_key" ON "ar_invoices"("tenant_id", "source_system", "source_reference", "invoice_type");

-- CreateIndex
CREATE INDEX "ar_invoice_templates_tenant_id_is_active_idx" ON "ar_invoice_templates"("tenant_id", "is_active");

-- CreateIndex
CREATE INDEX "ar_invoice_templates_tenant_id_is_default_idx" ON "ar_invoice_templates"("tenant_id", "is_default");

-- CreateIndex
CREATE INDEX "receipt_templates_tenant_id_is_active_idx" ON "receipt_templates"("tenant_id", "is_active");

-- CreateIndex
CREATE INDEX "ar_invoice_lines_invoice_id_idx" ON "ar_invoice_lines"("invoice_id");

-- CreateIndex
CREATE INDEX "ar_invoice_lines_tenant_id_classification_idx" ON "ar_invoice_lines"("tenant_id", "classification");

-- CreateIndex
CREATE INDEX "ar_invoice_status_history_invoice_id_idx" ON "ar_invoice_status_history"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "ar_credit_notes_source_reference_key" ON "ar_credit_notes"("source_reference");

-- CreateIndex
CREATE UNIQUE INDEX "ar_credit_notes_resulting_customer_credit_id_key" ON "ar_credit_notes"("resulting_customer_credit_id");

-- CreateIndex
CREATE INDEX "ar_credit_notes_tenant_id_invoice_id_idx" ON "ar_credit_notes"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "ar_credit_notes_tenant_id_status_idx" ON "ar_credit_notes"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ar_credit_notes_tenant_id_credit_note_number_key" ON "ar_credit_notes"("tenant_id", "credit_note_number");

-- CreateIndex
CREATE INDEX "ar_credit_note_lines_credit_note_id_idx" ON "ar_credit_note_lines"("credit_note_id");

-- CreateIndex
CREATE INDEX "ar_customer_credits_tenant_id_customer_id_status_idx" ON "ar_customer_credits"("tenant_id", "customer_id", "status");

-- CreateIndex
CREATE INDEX "ar_customer_credit_transactions_customer_credit_id_idx" ON "ar_customer_credit_transactions"("customer_credit_id");

-- CreateIndex
CREATE INDEX "ar_customer_credit_transactions_tenant_id_invoice_id_idx" ON "ar_customer_credit_transactions"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "ar_payments_tenant_id_customer_id_idx" ON "ar_payments"("tenant_id", "customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "ar_payments_tenant_id_idempotency_key_key" ON "ar_payments"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE INDEX "ar_payment_allocations_tenant_id_invoice_id_idx" ON "ar_payment_allocations"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "ar_payment_allocations_tenant_id_payment_id_idx" ON "ar_payment_allocations"("tenant_id", "payment_id");

-- CreateIndex
CREATE UNIQUE INDEX "ar_payment_reversals_payment_allocation_id_key" ON "ar_payment_reversals"("payment_allocation_id");

-- CreateIndex
CREATE INDEX "ar_refunds_tenant_id_invoice_id_idx" ON "ar_refunds"("tenant_id", "invoice_id");

-- CreateIndex
CREATE INDEX "ar_refunds_tenant_id_status_idx" ON "ar_refunds"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ar_refunds_tenant_id_idempotency_key_key" ON "ar_refunds"("tenant_id", "idempotency_key");

-- CreateIndex
CREATE UNIQUE INDEX "ar_integration_clients_client_id_key" ON "ar_integration_clients"("client_id");

-- CreateIndex
CREATE INDEX "ar_integration_clients_tenant_id_status_idx" ON "ar_integration_clients"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "ar_idempotency_records_tenant_id_scope_key_idempotency_key_key" ON "ar_idempotency_records"("tenant_id", "scope_key", "idempotency_key");

-- CreateIndex
CREATE INDEX "ar_webhook_endpoints_tenant_id_status_idx" ON "ar_webhook_endpoints"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "ar_webhook_deliveries_tenant_id_status_next_attempt_at_idx" ON "ar_webhook_deliveries"("tenant_id", "status", "next_attempt_at");

-- CreateIndex
CREATE UNIQUE INDEX "ar_webhook_deliveries_endpoint_id_event_id_key" ON "ar_webhook_deliveries"("endpoint_id", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "scheduled_job_configs_job_key_key" ON "scheduled_job_configs"("job_key");

-- CreateIndex
CREATE UNIQUE INDEX "tenant_scheduled_jobs_owner_id_job_key_key" ON "tenant_scheduled_jobs"("owner_id", "job_key");

-- CreateIndex
CREATE INDEX "scheduled_job_runs_job_key_owner_id_started_at_idx" ON "scheduled_job_runs"("job_key", "owner_id", "started_at");

-- CreateIndex
CREATE INDEX "promotion_campaigns_tenant_id_status_idx" ON "promotion_campaigns"("tenant_id", "status");

-- CreateIndex
CREATE INDEX "promotion_campaigns_tenant_id_start_at_end_at_idx" ON "promotion_campaigns"("tenant_id", "start_at", "end_at");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_campaign_versions_campaign_id_version_key" ON "promotion_campaign_versions"("campaign_id", "version");

-- CreateIndex
CREATE INDEX "promotion_voucher_batches_tenant_id_campaign_id_idx" ON "promotion_voucher_batches"("tenant_id", "campaign_id");

-- CreateIndex
CREATE INDEX "promotion_vouchers_tenant_id_campaign_id_idx" ON "promotion_vouchers"("tenant_id", "campaign_id");

-- CreateIndex
CREATE INDEX "promotion_vouchers_tenant_id_customer_id_idx" ON "promotion_vouchers"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "promotion_vouchers_tenant_id_status_idx" ON "promotion_vouchers"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_vouchers_tenant_id_code_key" ON "promotion_vouchers"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_vouchers_tenant_id_issuance_key_key" ON "promotion_vouchers"("tenant_id", "issuance_key");

-- CreateIndex
CREATE INDEX "promotion_redemptions_tenant_id_status_expires_at_idx" ON "promotion_redemptions"("tenant_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "promotion_redemptions_tenant_id_customer_id_idx" ON "promotion_redemptions"("tenant_id", "customer_id");

-- CreateIndex
CREATE INDEX "promotion_redemptions_tenant_id_redeemed_at_idx" ON "promotion_redemptions"("tenant_id", "redeemed_at");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_redemptions_tenant_id_sale_id_key" ON "promotion_redemptions"("tenant_id", "sale_id");

-- CreateIndex
CREATE INDEX "promotion_redemption_offers_tenant_id_campaign_id_status_idx" ON "promotion_redemption_offers"("tenant_id", "campaign_id", "status");

-- CreateIndex
CREATE INDEX "promotion_redemption_offers_tenant_id_campaign_id_customer_id_idx" ON "promotion_redemption_offers"("tenant_id", "campaign_id", "customer_id");

-- CreateIndex
CREATE INDEX "promotion_redemption_offers_voucher_id_idx" ON "promotion_redemption_offers"("voucher_id");

-- CreateIndex
CREATE INDEX "promotion_line_allocations_tenant_id_item_id_idx" ON "promotion_line_allocations"("tenant_id", "item_id");

-- CreateIndex
CREATE INDEX "promotion_refund_events_tenant_id_needs_review_idx" ON "promotion_refund_events"("tenant_id", "needs_review");

-- CreateIndex
CREATE UNIQUE INDEX "promotion_refund_events_redemption_id_refund_id_key" ON "promotion_refund_events"("redemption_id", "refund_id");

-- CreateIndex
CREATE INDEX "promotion_issuance_rules_tenant_id_trigger_active_idx" ON "promotion_issuance_rules"("tenant_id", "trigger", "active");

-- CreateIndex
CREATE INDEX "promotion_attempts_tenant_id_actor_id_created_at_idx" ON "promotion_attempts"("tenant_id", "actor_id", "created_at");

-- CreateIndex
CREATE INDEX "promotion_attempts_tenant_id_created_at_idx" ON "promotion_attempts"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "promotion_events_tenant_id_entity_type_entity_id_idx" ON "promotion_events"("tenant_id", "entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "promotion_events_tenant_id_created_at_idx" ON "promotion_events"("tenant_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "partners_code_key" ON "partners"("code");

-- CreateIndex
CREATE UNIQUE INDEX "partners_account_id_key" ON "partners"("account_id");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_catalog_items_code_key" ON "subscription_catalog_items"("code");

-- CreateIndex
CREATE UNIQUE INDEX "partner_services_partner_id_catalog_item_id_key" ON "partner_services"("partner_id", "catalog_item_id");

-- CreateIndex
CREATE INDEX "partner_leads_partner_id_stage_idx" ON "partner_leads"("partner_id", "stage");

-- CreateIndex
CREATE INDEX "partner_leads_normalized_email_idx" ON "partner_leads"("normalized_email");

-- CreateIndex
CREATE INDEX "partner_leads_normalized_phone_idx" ON "partner_leads"("normalized_phone");

-- CreateIndex
CREATE INDEX "partner_leads_normalized_name_idx" ON "partner_leads"("normalized_name");

-- CreateIndex
CREATE INDEX "partner_lead_activities_lead_id_created_at_idx" ON "partner_lead_activities"("lead_id", "created_at");

-- CreateIndex
CREATE INDEX "partner_client_assignments_tenant_id_effective_to_idx" ON "partner_client_assignments"("tenant_id", "effective_to");

-- CreateIndex
CREATE INDEX "partner_client_assignments_partner_id_effective_to_idx" ON "partner_client_assignments"("partner_id", "effective_to");

-- CreateIndex
CREATE INDEX "partner_assignment_requests_status_created_at_idx" ON "partner_assignment_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "partner_assignment_requests_partner_id_idx" ON "partner_assignment_requests"("partner_id");

-- CreateIndex
CREATE UNIQUE INDEX "partner_quotes_number_key" ON "partner_quotes"("number");

-- CreateIndex
CREATE INDEX "partner_quotes_partner_id_status_idx" ON "partner_quotes"("partner_id", "status");

-- CreateIndex
CREATE INDEX "partner_quotes_root_quote_id_idx" ON "partner_quotes"("root_quote_id");

-- CreateIndex
CREATE INDEX "partner_quotes_client_tenant_id_idx" ON "partner_quotes"("client_tenant_id");

-- CreateIndex
CREATE INDEX "partner_quote_lines_quote_id_idx" ON "partner_quote_lines"("quote_id");

-- CreateIndex
CREATE UNIQUE INDEX "client_subscriptions_source_quote_id_key" ON "client_subscriptions"("source_quote_id");

-- CreateIndex
CREATE INDEX "client_subscriptions_tenant_id_idx" ON "client_subscriptions"("tenant_id");

-- CreateIndex
CREATE INDEX "client_subscriptions_partner_id_idx" ON "client_subscriptions"("partner_id");

-- CreateIndex
CREATE INDEX "client_subscriptions_status_current_period_end_idx" ON "client_subscriptions"("status", "current_period_end");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_packages_subscription_id_version_key" ON "subscription_packages"("subscription_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "subscription_packages_source_quote_id_key" ON "subscription_packages"("source_quote_id");

-- CreateIndex
CREATE INDEX "subscription_earning_entitlements_subscription_id_effective_from_idx" ON "subscription_earning_entitlements"("subscription_id", "effective_from");

-- CreateIndex
CREATE INDEX "billing_model_transitions_subscription_id_status_idx" ON "billing_model_transitions"("subscription_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "provisioning_runs_quote_id_key" ON "provisioning_runs"("quote_id");

-- CreateIndex
CREATE INDEX "provisioning_runs_status_idx" ON "provisioning_runs"("status");

-- CreateIndex
CREATE INDEX "client_invitations_tenant_id_idx" ON "client_invitations"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_number_key" ON "platform_invoices"("number");

-- CreateIndex
CREATE UNIQUE INDEX "platform_invoices_idempotency_key_key" ON "platform_invoices"("idempotency_key");

-- CreateIndex
CREATE INDEX "platform_invoices_bill_to_tenant_id_idx" ON "platform_invoices"("bill_to", "tenant_id");

-- CreateIndex
CREATE INDEX "platform_invoices_partner_id_idx" ON "platform_invoices"("partner_id");

-- CreateIndex
CREATE INDEX "platform_invoices_subscription_id_idx" ON "platform_invoices"("subscription_id");

-- CreateIndex
CREATE INDEX "platform_invoices_status_due_at_idx" ON "platform_invoices"("status", "due_at");

-- CreateIndex
CREATE INDEX "platform_invoice_lines_invoice_id_idx" ON "platform_invoice_lines"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_payments_idempotency_key_key" ON "platform_payments"("idempotency_key");

-- CreateIndex
CREATE INDEX "platform_payments_invoice_id_idx" ON "platform_payments"("invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_payments_provider_provider_reference_key" ON "platform_payments"("provider", "provider_reference");

-- CreateIndex
CREATE UNIQUE INDEX "platform_payment_events_provider_event_id_key" ON "platform_payment_events"("provider", "event_id");

-- CreateIndex
CREATE UNIQUE INDEX "commission_policy_versions_policy_id_version_key" ON "commission_policy_versions"("policy_id", "version");

-- CreateIndex
CREATE UNIQUE INDEX "commission_entries_source_key_key" ON "commission_entries"("source_key");

-- CreateIndex
CREATE INDEX "commission_entries_partner_id_status_idx" ON "commission_entries"("partner_id", "status");

-- CreateIndex
CREATE INDEX "commission_entries_invoice_id_idx" ON "commission_entries"("invoice_id");

-- CreateIndex
CREATE INDEX "commission_entries_payout_id_idx" ON "commission_entries"("payout_id");

-- CreateIndex
CREATE UNIQUE INDEX "partner_payouts_number_key" ON "partner_payouts"("number");

-- CreateIndex
CREATE INDEX "partner_payouts_partner_id_status_idx" ON "partner_payouts"("partner_id", "status");

-- CreateIndex
CREATE INDEX "reseller_client_collections_partner_id_subscription_id_idx" ON "reseller_client_collections"("partner_id", "subscription_id");

-- CreateIndex
CREATE INDEX "partner_audit_events_entity_type_entity_id_idx" ON "partner_audit_events"("entity_type", "entity_id");

-- CreateIndex
CREATE INDEX "partner_audit_events_partner_id_created_at_idx" ON "partner_audit_events"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "partner_audit_events_created_at_idx" ON "partner_audit_events"("created_at");

-- CreateIndex
CREATE INDEX "platform_notifications_recipient_account_id_read_at_idx" ON "platform_notifications"("recipient_account_id", "read_at");

-- CreateIndex
CREATE INDEX "platform_notifications_recipient_account_id_created_at_idx" ON "platform_notifications"("recipient_account_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "online_payment_configs_tenant_id_key" ON "online_payment_configs"("tenant_id");

-- CreateIndex
CREATE UNIQUE INDEX "online_payment_configs_webhook_token_key" ON "online_payment_configs"("webhook_token");

-- CreateIndex
CREATE INDEX "online_payments_tenant_id_sale_status_paid_at_idx" ON "online_payments"("tenant_id", "sale_status", "paid_at");

-- CreateIndex
CREATE INDEX "online_payments_tenant_id_status_expires_at_idx" ON "online_payments"("tenant_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "online_payments_tenant_id_created_at_idx" ON "online_payments"("tenant_id", "created_at");

-- CreateIndex
CREATE INDEX "online_payments_tenant_id_provider_intent_id_idx" ON "online_payments"("tenant_id", "provider_intent_id");

-- CreateIndex
CREATE INDEX "online_payments_tenant_id_provider_session_id_idx" ON "online_payments"("tenant_id", "provider_session_id");

-- CreateIndex
CREATE UNIQUE INDEX "online_payments_tenant_id_reference_key" ON "online_payments"("tenant_id", "reference");

-- CreateIndex
CREATE UNIQUE INDEX "online_payment_events_provider_event_id_key" ON "online_payment_events"("provider_event_id");

-- CreateIndex
CREATE INDEX "online_payment_events_tenant_id_received_at_idx" ON "online_payment_events"("tenant_id", "received_at");

-- CreateIndex
CREATE INDEX "guest_folios_tenant_id_status_idx" ON "guest_folios"("tenant_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "guest_folios_tenant_id_code_key" ON "guest_folios"("tenant_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "guest_folios_tenant_id_source_system_external_booking_ref_key" ON "guest_folios"("tenant_id", "source_system", "external_booking_ref");

-- CreateIndex
CREATE INDEX "guest_folio_charges_folio_id_status_idx" ON "guest_folio_charges"("folio_id", "status");

-- CreateIndex
CREATE INDEX "guest_folio_charges_tenant_id_invoice_id_idx" ON "guest_folio_charges"("tenant_id", "invoice_id");

-- CreateIndex
CREATE UNIQUE INDEX "guest_folio_charges_tenant_id_sale_id_key" ON "guest_folio_charges"("tenant_id", "sale_id");

-- CreateIndex
CREATE UNIQUE INDEX "license_keys_key_id_key" ON "license_keys"("key_id");

-- CreateIndex
CREATE UNIQUE INDEX "license_keys_supersedes_id_key" ON "license_keys"("supersedes_id");

-- CreateIndex
CREATE INDEX "license_keys_tenant_id_issued_at_idx" ON "license_keys"("tenant_id", "issued_at");

-- CreateIndex
CREATE INDEX "license_keys_expires_at_idx" ON "license_keys"("expires_at");


CREATE TRIGGER IF NOT EXISTS procurement_events_seq_seq AFTER INSERT ON "procurement_events" WHEN NEW."seq" = 0 BEGIN UPDATE "procurement_events" SET "seq" = NEW.rowid WHERE rowid = NEW.rowid; END;
