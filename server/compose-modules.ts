// The route groups the per-service entry files register for the cloud, minus the cloud-only ones
// (admin portal, license issuing, online payments, partners and marketplaces are stubbed at bundle time).
import type { Express } from "express";
import { registerJobOrderRoutes } from "../../posibli-integration/server/job-orders/routes-job-orders";
import { registerJobOrderTemplateRoutes } from "../../posibli-integration/server/job-orders/routes-job-order-templates";
import { registerJobOrderInvoicingRoutes } from "../../posibli-integration/server/job-orders/routes-job-order-invoicing";
import { registerInventoryCountRoutes } from "../../posibli-integration/server/inventory/routes-inventory-counts";
import { registerSharedInventoryCountRoutes } from "../../posibli-integration/server/inventory/routes-inventory-counts-shared";
import { registerStockAdjustmentRoutes } from "../../posibli-integration/server/inventory/routes-stock-adjustments";
import { registerSupplierRoutes } from "../../posibli-integration/server/procurement/routes-suppliers";
import { registerPurchaseOrderRoutes } from "../../posibli-integration/server/procurement/routes-purchase-orders";
import { registerLocationRoutes } from "../../posibli-integration/server/organization/routes-locations";
import { registerInventoryValuationRoutes } from "../../posibli-integration/server/inventory/routes-inventory-valuation";
import { registerInventoryHistoryRoutes } from "../../posibli-integration/server/inventory/routes-inventory-history";
import { registerInventoryReconciliationRoutes } from "../../posibli-integration/server/inventory/routes-inventory-reconciliation";
import { registerInventoryConversionsRoutes } from "../../posibli-integration/server/inventory/routes-inventory-conversions";
import { registerInventoryLossReportRoutes } from "../../posibli-integration/server/inventory/routes-inventory-loss-report";
import { registerInventoryReconciliationReportRoutes } from "../../posibli-integration/server/inventory/routes-inventory-reconciliation-report";
import { registerInventoryValuationReportRoutes } from "../../posibli-integration/server/inventory/routes-inventory-valuation-report";
import { registerBomCostReportRoutes } from "../../posibli-integration/server/inventory/routes-bom-cost-report";
import { registerMarkupMarginReportRoutes } from "../../posibli-integration/server/sales/routes-markup-margin-report";
import { registerAccountingRoutes } from "../../posibli-integration/server/accounting/routes-accounting";
import { registerAccountingFinancialReportsRoutes } from "../../posibli-integration/server/accounting/routes-accounting-financial-reports";
import { registerArInvoiceRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-invoices";
import { registerArCreditNoteRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-credit-notes";
import { registerArCustomerCreditRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-customer-credits";
import { registerArRefundRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-refunds";
import { registerArIntegrationClientRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-integration-clients";
import { registerArWebhookRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-webhooks";
import { registerArSettingsRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-settings";
import { registerArInvoiceTemplateRoutes } from "../../posibli-integration/server/accounts-receivable/routes-ar-invoice-templates";
import { registerGuestFolioRoutes } from "../../posibli-integration/server/guest-folios/routes-guest-folios";
import { registerProcurementRoutes } from "../../posibli-integration/server/procurement/routes-procurement";
import { registerRequisitionRoutes } from "../../posibli-integration/server/procurement/routes-requisitions";
import { registerRfqRoutes } from "../../posibli-integration/server/procurement/routes-rfqs";
import { registerQuotationRoutes } from "../../posibli-integration/server/procurement/routes-quotations";
import { registerSupplierInvoiceRoutes } from "../../posibli-integration/server/procurement/routes-supplier-invoices";
import { registerThreeWayMatchRoutes } from "../../posibli-integration/server/procurement/routes-three-way-match";
import { registerBudgetRoutes } from "../../posibli-integration/server/procurement/routes-budgets";
import { registerPurchaseReturnRoutes } from "../../posibli-integration/server/procurement/routes-purchase-returns";
import { registerSupplierCreditRoutes } from "../../posibli-integration/server/procurement/routes-supplier-credits";
import { registerSupplierPaymentRoutes } from "../../posibli-integration/server/procurement/routes-supplier-payments";
import { registerProcurementReportRoutes } from "../../posibli-integration/server/procurement/routes-procurement-reports";
import { registerSalesRequestRoutes } from "../../posibli-integration/server/procurement/routes-sales-request";
import { registerTransferOrderRoutes } from "../../posibli-integration/server/inventory/routes-transfer-orders";
import { registerStorageLocationRoutes } from "../../posibli-integration/server/organization/routes-storage-locations";
import { registerQuarantineRoutes } from "../../posibli-integration/server/inventory/routes-quarantine";
import { registerPutawayRoutes } from "../../posibli-integration/server/inventory/routes-putaway";
import { registerPutawaySettingsRoutes } from "../../posibli-integration/server/inventory/routes-putaway-settings";
import { registerItemLocationRoutes } from "../../posibli-integration/server/inventory/routes-item-locations";

export function registerKeptModules(app: Express) {
  // job orders
  registerJobOrderRoutes(app); registerJobOrderTemplateRoutes(app); registerJobOrderInvoicingRoutes(app);
  // inventory management
  registerInventoryCountRoutes(app); registerSharedInventoryCountRoutes(app); registerStockAdjustmentRoutes(app);
  registerSupplierRoutes(app); registerPurchaseOrderRoutes(app); registerLocationRoutes(app);
  registerInventoryValuationRoutes(app); registerInventoryHistoryRoutes(app); registerInventoryReconciliationRoutes(app);
  registerInventoryConversionsRoutes(app); registerInventoryLossReportRoutes(app);
  registerInventoryReconciliationReportRoutes(app); registerInventoryValuationReportRoutes(app);
  registerBomCostReportRoutes(app); registerMarkupMarginReportRoutes(app);
  // accounting
  registerAccountingRoutes(app); registerAccountingFinancialReportsRoutes(app);
  // invoicing / accounts receivable (online payments are cut)
  registerArInvoiceRoutes(app); registerArCreditNoteRoutes(app); registerArCustomerCreditRoutes(app);
  registerArRefundRoutes(app); registerArIntegrationClientRoutes(app); registerArWebhookRoutes(app);
  registerArSettingsRoutes(app); registerArInvoiceTemplateRoutes(app); registerGuestFolioRoutes(app);
  // procurement
  registerProcurementRoutes(app); registerRequisitionRoutes(app); registerRfqRoutes(app); registerQuotationRoutes(app);
  registerSupplierInvoiceRoutes(app); registerThreeWayMatchRoutes(app); registerBudgetRoutes(app);
  registerPurchaseReturnRoutes(app); registerSupplierCreditRoutes(app); registerSupplierPaymentRoutes(app);
  registerProcurementReportRoutes(app); registerSalesRequestRoutes(app);
  // warehouse
  registerTransferOrderRoutes(app); registerStorageLocationRoutes(app); registerQuarantineRoutes(app);
  registerPutawayRoutes(app); registerPutawaySettingsRoutes(app); registerItemLocationRoutes(app);
}
