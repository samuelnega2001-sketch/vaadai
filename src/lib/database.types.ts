/**
 * Database types for the VaadAI schema (migrations 0001 + 0002).
 * Regenerate with: npx supabase gen types typescript --project-id <ref> > src/lib/database.types.ts
 */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

type Row<T> = T;
type Insert<T, Required extends keyof T> = Partial<T> & Pick<T, Required>;

export type Building = {
  id: string;
  name: string;
  address: string;
  city: string;
  total_apartments: number;
  monthly_fee_default: number;
  current_balance: number;
  subscription_status: "trial" | "active" | "past_due" | "cancelled";
  terms_accepted_at: string | null;
  created_at: string;
};

export type Profile = {
  id: string;
  full_name: string | null;
  phone: string | null;
  privacy_consent_at: string | null;
  created_at: string;
};

export type Role = "admin" | "treasurer" | "resident";

export type Apartment = {
  id: string;
  building_id: string;
  apartment_number: string;
  floor: number | null;
  resident_id: string | null;
  resident_name: string | null;
  resident_phone: string | null;
  custom_monthly_fee: number | null;
  role: Role;
  whatsapp_opt_in: boolean;
  whatsapp_consent_at: string | null;
  invite_code: string | null;
  created_at: string;
};

export type PaymentStatus = "pending" | "paid" | "overdue" | "cancelled";

export type PaymentRequest = {
  id: string;
  building_id: string;
  apartment_id: string;
  billing_month: string;
  amount: number;
  status: PaymentStatus;
  payment_link: string | null;
  external_transaction_id: string | null;
  receipt_url: string | null;
  paid_at: string | null;
  reminder_count: number;
  created_at: string;
};

export type Expense = {
  id: string;
  building_id: string;
  uploaded_by: string | null;
  vendor_name: string;
  category: string;
  amount: number;
  expense_date: string;
  description: string | null;
  receipt_image_url: string | null;
  is_ai_parsed: boolean;
  created_at: string;
};

export type Urgency = "low" | "medium" | "high" | "critical";
export type TicketStatus = "open" | "in_progress" | "resolved" | "closed";

export type MaintenanceTicket = {
  id: string;
  building_id: string;
  reported_by: string | null;
  title: string;
  description: string | null;
  category: string;
  urgency: Urgency;
  status: TicketStatus;
  image_url: string | null;
  created_at: string;
};

export type AuditLog = {
  id: number;
  building_id: string | null;
  actor_id: string | null;
  action_type: "INSERT" | "UPDATE" | "DELETE";
  table_name: string;
  record_id: string | null;
  old_data: Json | null;
  new_data: Json | null;
  ip_address: string | null;
  created_at: string;
};

export type VettedVendor = {
  id: string;
  company_name: string;
  category: string;
  service_cities: string[];
  phone: string | null;
  rating: number | null;
  is_active: boolean;
};

type Table<R, I> = { Row: Row<R>; Insert: I; Update: Partial<R>; Relationships: [] };

export type Database = {
  public: {
    Tables: {
      buildings: Table<Building, Insert<Building, "name" | "address" | "city" | "total_apartments">>;
      profiles: Table<Profile, Insert<Profile, "id">>;
      apartments: Table<Apartment, Insert<Apartment, "building_id" | "apartment_number">>;
      payment_requests: Table<
        PaymentRequest,
        Insert<PaymentRequest, "building_id" | "apartment_id" | "billing_month" | "amount">
      >;
      expenses: Table<Expense, Insert<Expense, "building_id" | "vendor_name" | "amount">>;
      maintenance_tickets: Table<MaintenanceTicket, Insert<MaintenanceTicket, "building_id" | "title">>;
      audit_logs: Table<AuditLog, never>;
      vetted_vendors: Table<VettedVendor, never>;
    };
    Views: { [_ in never]: never };
    Functions: {
      create_building: {
        Args: {
          p_name: string;
          p_address: string;
          p_city: string;
          p_total_apartments: number;
          p_monthly_fee_default: number;
          p_apartment_number: string;
          p_accept_terms: boolean;
        };
        Returns: string;
      };
      set_whatsapp_consent: { Args: { p_apartment_id: string; p_opt_in: boolean }; Returns: undefined };
      claim_apartment: { Args: { p_invite_code: string }; Returns: string };
      generate_building_billing: { Args: { p_building_id: string; p_month?: string | null }; Returns: number };
    };
    Enums: { [_ in never]: never };
    CompositeTypes: { [_ in never]: never };
  };
};
