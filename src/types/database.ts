export type VisibilityMode = "private" | "shared_summary" | "fully_shared";
export type WorkspaceRole = "owner" | "member";
export type InvitationStatus = "pending" | "accepted" | "revoked" | "expired";
export type AccountKind = "bank" | "cash";
export type AccountType = "savings" | "current" | "salary" | "cash" | "other";
export type AccountStatus = "active" | "inactive" | "closed";
export type PaymentChannel =
  | "upi"
  | "phonepe"
  | "bhim"
  | "samsung_pay"
  | "whatsapp_pay"
  | "debit_card"
  | "netbanking"
  | "cash"
  | "other";
export type TransactionType =
  | "income"
  | "expense"
  | "internal_transfer"
  | "shared_expense"
  | "loan"
  | "loan_repayment"
  | "reimbursement"
  | "settlement"
  | "refund"
  | "advance"
  | "temp_holding"
  | "purchase_advance"
  | "adjustment";
export type TransactionStatus =
  | "draft"
  | "pending_review"
  | "approved"
  | "rejected"
  | "cancelled";
export type SplitMode =
  | "equal"
  | "exact"
  | "percentage"
  | "full_other"
  | "full_self";
export type LoanKind =
  | "loan"
  | "temp_holding"
  | "purchase_advance"
  | "other_transfer";
export type LoanStatus = "active" | "partially_repaid" | "repaid" | "waived";
export type RepaymentKind =
  | "quick"
  | "full"
  | "instalment"
  | "flexible"
  | "long_term"
  | "waiver";

export interface UpiEntry {
  id: string;
  label: string;
  upi_id: string;
  is_default: boolean;
}

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string;
          display_name: string;
          avatar_url: string | null;
          preferred_currency: string;
          timezone: string;
          default_visibility: VisibilityMode;
          upi_id: string;
          upi_ids: UpiEntry[];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string;
          display_name?: string;
          avatar_url?: string | null;
          preferred_currency?: string;
          timezone?: string;
          default_visibility?: VisibilityMode;
        };
        Update: {
          full_name?: string;
          display_name?: string;
          avatar_url?: string | null;
          preferred_currency?: string;
          timezone?: string;
          default_visibility?: VisibilityMode;
          upi_id?: string;
          upi_ids?: UpiEntry[];
        };
        Relationships: [];
      };
      user_private_preferences: {
        Row: {
          user_id: string;
          hide_private_balances_on_shared: boolean;
          require_reauth_for_exports: boolean;
          budget_alert_threshold_pct: number;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          user_id: string;
          hide_private_balances_on_shared?: boolean;
          require_reauth_for_exports?: boolean;
          budget_alert_threshold_pct?: number;
        };
        Update: {
          hide_private_balances_on_shared?: boolean;
          require_reauth_for_exports?: boolean;
          budget_alert_threshold_pct?: number;
        };
        Relationships: [];
      };
      workspaces: {
        Row: {
          id: string;
          name: string;
          currency: string;
          timezone: string;
          max_members: number;
          created_by: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          currency?: string;
          timezone?: string;
          max_members?: number;
          created_by: string;
        };
        Update: {
          name?: string;
          currency?: string;
          timezone?: string;
        };
        Relationships: [];
      };
      workspace_members: {
        Row: {
          id: string;
          workspace_id: string;
          user_id: string;
          role: WorkspaceRole;
          joined_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          user_id: string;
          role?: WorkspaceRole;
        };
        Update: {
          role?: WorkspaceRole;
        };
        Relationships: [];
      };
      workspace_invitations: {
        Row: {
          id: string;
          workspace_id: string;
          invited_by: string;
          invited_email: string;
          token: string;
          status: InvitationStatus;
          expires_at: string;
          accepted_by: string | null;
          accepted_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          invited_by: string;
          invited_email: string;
          status?: InvitationStatus;
        };
        Update: {
          status?: InvitationStatus;
          accepted_by?: string | null;
          accepted_at?: string | null;
        };
        Relationships: [];
      };
      audit_logs: {
        Row: {
          id: string;
          workspace_id: string | null;
          actor_id: string;
          action: string;
          entity_type: string;
          entity_id: string | null;
          visibility: VisibilityMode;
          metadata: Record<string, unknown>;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id?: string | null;
          actor_id: string;
          action: string;
          entity_type: string;
          entity_id?: string | null;
          visibility?: VisibilityMode;
          metadata?: Record<string, unknown>;
        };
        Update: never;
        Relationships: [];
      };
      accounts: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          account_kind: AccountKind;
          account_name: string;
          bank_name: string;
          nickname: string;
          account_type: AccountType;
          masked_number: string;
          currency: string;
          opening_balance_paise: number;
          current_balance_paise: number;
          verified_balance_paise: number | null;
          verified_at: string | null;
          status: AccountStatus;
          visibility: VisibilityMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          account_kind?: AccountKind;
          account_name: string;
          bank_name?: string;
          nickname?: string;
          account_type?: AccountType;
          masked_number?: string;
          currency?: string;
          opening_balance_paise?: number;
          current_balance_paise?: number;
          verified_balance_paise?: number | null;
          verified_at?: string | null;
          status?: AccountStatus;
          visibility?: VisibilityMode;
        };
        Update: {
          account_name?: string;
          bank_name?: string;
          nickname?: string;
          account_type?: AccountType;
          masked_number?: string;
          verified_balance_paise?: number | null;
          verified_at?: string | null;
          status?: AccountStatus;
          visibility?: VisibilityMode;
        };
        Relationships: [];
      };
      debit_cards: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          account_id: string;
          card_name: string;
          last_four: string;
          network: string;
          status: AccountStatus;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          account_id: string;
          card_name: string;
          last_four: string;
          network?: string;
          status?: AccountStatus;
        };
        Update: {
          card_name?: string;
          last_four?: string;
          network?: string;
          status?: AccountStatus;
        };
        Relationships: [];
      };
      transactions: {
        Row: {
          id: string;
          workspace_id: string;
          created_by: string;
          actual_payer_id: string;
          account_id: string | null;
          destination_account_id: string | null;
          payment_channel: PaymentChannel;
          transaction_type: TransactionType;
          amount_paise: number;
          currency: string;
          occurred_at: string;
          category: string;
          merchant_or_source: string;
          description: string;
          note: string;
          reference_number: string;
          visibility: VisibilityMode;
          status: TransactionStatus;
          related_transaction_id: string | null;
          attachment_path: string | null;
          delete_requested_by: string | null;
          delete_requested_at: string | null;
          delete_reason: string;
          unlocked_until: string | null;
          unlock_requested_by: string | null;
          unlock_reason: string;
          unlock_requested_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          created_by: string;
          actual_payer_id: string;
          account_id?: string | null;
          destination_account_id?: string | null;
          payment_channel?: PaymentChannel;
          transaction_type: TransactionType;
          amount_paise: number;
          currency?: string;
          occurred_at?: string;
          category?: string;
          merchant_or_source?: string;
          description: string;
          note?: string;
          reference_number?: string;
          visibility?: VisibilityMode;
          status?: TransactionStatus;
          related_transaction_id?: string | null;
        };
        Update: {
          status?: TransactionStatus;
          note?: string;
          category?: string;
          description?: string;
          attachment_path?: string | null;
        };
        Relationships: [];
      };
      transaction_splits: {
        Row: {
          id: string;
          transaction_id: string;
          user_id: string;
          share_amount_paise: number;
          share_percentage: number | null;
          split_mode: SplitMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          transaction_id: string;
          user_id: string;
          share_amount_paise: number;
          share_percentage?: number | null;
          split_mode?: SplitMode;
        };
        Update: {
          share_amount_paise?: number;
          share_percentage?: number | null;
          split_mode?: SplitMode;
        };
        Relationships: [];
      };
      split_audit_history: {
        Row: {
          id: string;
          transaction_id: string;
          changed_by: string;
          previous_splits: unknown;
          new_splits: unknown;
          reason: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      transaction_approvals: {
        Row: {
          id: string;
          transaction_id: string;
          actor_id: string;
          decision: TransactionStatus;
          comment: string;
          created_at: string;
        };
        Insert: never;
        Update: never;
        Relationships: [];
      };
      settlement_allocations: {
        Row: {
          id: string;
          settlement_transaction_id: string;
          target_transaction_id: string;
          allocated_paise: number;
          created_at: string;
        };
        Insert: {
          settlement_transaction_id: string;
          target_transaction_id: string;
          allocated_paise: number;
        };
        Update: never;
        Relationships: [];
      };
      loans: {
        Row: {
          id: string;
          workspace_id: string;
          created_by: string;
          lender_id: string;
          borrower_id: string;
          loan_kind: LoanKind;
          principal_paise: number;
          outstanding_paise: number;
          loan_date: string;
          due_date: string | null;
          repayment_schedule: string;
          description: string;
          status: LoanStatus;
          approval_status: "pending_review" | "approved" | "rejected";
          interest_type: "none" | "monthly" | "yearly";
          interest_rate_bps: number;
          visibility: VisibilityMode;
          linked_transaction_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          created_by: string;
          lender_id: string;
          borrower_id: string;
          loan_kind?: LoanKind;
          principal_paise: number;
          outstanding_paise: number;
          loan_date?: string;
          due_date?: string | null;
          repayment_schedule?: string;
          description: string;
          status?: LoanStatus;
          approval_status?: "pending_review" | "approved" | "rejected";
          interest_type?: "none" | "monthly" | "yearly";
          interest_rate_bps?: number;
          visibility?: VisibilityMode;
          linked_transaction_id?: string | null;
        };
        Update: {
          due_date?: string | null;
          repayment_schedule?: string;
          description?: string;
          status?: LoanStatus;
          approval_status?: "pending_review" | "approved" | "rejected";
          interest_type?: "none" | "monthly" | "yearly";
          interest_rate_bps?: number;
          outstanding_paise?: number;
        };
        Relationships: [];
      };
      loan_repayments: {
        Row: {
          id: string;
          loan_id: string;
          created_by: string;
          repayment_kind: RepaymentKind;
          amount_paise: number;
          repaid_at: string;
          account_id: string | null;
          payment_channel: PaymentChannel;
          linked_transaction_id: string | null;
          note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          loan_id: string;
          created_by: string;
          repayment_kind?: RepaymentKind;
          amount_paise: number;
          repaid_at?: string;
          account_id?: string | null;
          payment_channel?: PaymentChannel;
          linked_transaction_id?: string | null;
          note?: string;
        };
        Update: never;
        Relationships: [];
      };
      external_long_term_payments: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          external_person_name: string;
          direction: "you_gave" | "you_received";
          kind: "personal" | "temp_holding" | "purchase_advance" | "other_transfer";
          principal_paise: number;
          outstanding_paise: number;
          payment_date: string;
          due_date: string | null;
          interest_type: "none" | "monthly" | "yearly";
          interest_rate_bps: number;
          description: string;
          status: "active" | "partially_repaid" | "repaid" | "waived";
          visibility: VisibilityMode;
          linked_transaction_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          external_person_name: string;
          direction: "you_gave" | "you_received";
          kind?: "personal" | "temp_holding" | "purchase_advance" | "other_transfer";
          principal_paise: number;
          outstanding_paise: number;
          payment_date?: string;
          due_date?: string | null;
          interest_type?: "none" | "monthly" | "yearly";
          interest_rate_bps?: number;
          description: string;
          status?: "active" | "partially_repaid" | "repaid" | "waived";
          visibility?: VisibilityMode;
          linked_transaction_id?: string | null;
        };
        Update: {
          due_date?: string | null;
          description?: string;
          status?: "active" | "partially_repaid" | "repaid" | "waived";
          outstanding_paise?: number;
        };
        Relationships: [];
      };
      external_long_term_repayments: {
        Row: {
          id: string;
          external_payment_id: string;
          created_by: string;
          repayment_kind: RepaymentKind;
          amount_paise: number;
          repaid_at: string;
          account_id: string | null;
          payment_channel: PaymentChannel;
          linked_transaction_id: string | null;
          note: string;
          created_at: string;
        };
        Insert: {
          id?: string;
          external_payment_id: string;
          created_by: string;
          repayment_kind?: RepaymentKind;
          amount_paise: number;
          repaid_at?: string;
          account_id?: string | null;
          payment_channel?: PaymentChannel;
          linked_transaction_id?: string | null;
          note?: string;
        };
        Update: never;
        Relationships: [];
      };
      budgets: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          name: string;
          category: string;
          period: "weekly" | "monthly" | "purpose";
          limit_paise: number;
          rollover_enabled: boolean;
          rollover_paise: number;
          alert_threshold_pct: number;
          purpose_note: string;
          is_shared: boolean;
          visibility: VisibilityMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          name: string;
          category?: string;
          period?: "weekly" | "monthly" | "purpose";
          limit_paise: number;
          rollover_enabled?: boolean;
          rollover_paise?: number;
          alert_threshold_pct?: number;
          purpose_note?: string;
          is_shared?: boolean;
          visibility?: VisibilityMode;
        };
        Update: {
          name?: string;
          limit_paise?: number;
          rollover_enabled?: boolean;
          rollover_paise?: number;
          alert_threshold_pct?: number;
        };
        Relationships: [];
      };
      parental_allowances: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          month_key: string;
          source: string;
          expected_paise: number;
          purpose: string;
          visibility: VisibilityMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          month_key: string;
          source?: string;
          expected_paise: number;
          purpose?: string;
          visibility?: VisibilityMode;
        };
        Update: {
          expected_paise?: number;
          purpose?: string;
        };
        Relationships: [];
      };
      parental_funding_deposits: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          allowance_id: string | null;
          deposit_date: string;
          source: string;
          amount_paise: number;
          purpose: string;
          is_regular: boolean;
          account_id: string | null;
          linked_transaction_id: string | null;
          visibility: VisibilityMode;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          allowance_id?: string | null;
          deposit_date?: string;
          source?: string;
          amount_paise: number;
          purpose?: string;
          is_regular?: boolean;
          account_id?: string | null;
          linked_transaction_id?: string | null;
          visibility?: VisibilityMode;
        };
        Update: never;
        Relationships: [];
      };
      recurring_payments: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          name: string;
          category: string;
          recurrence: "weekly" | "monthly" | "yearly" | "custom";
          custom_days: number | null;
          expected_amount_paise: number;
          is_variable_amount: boolean;
          next_renewal_date: string;
          account_id: string | null;
          payment_channel: PaymentChannel;
          status: "active" | "paused" | "cancelled";
          is_shared: boolean;
          visibility: VisibilityMode;
          note: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          name: string;
          category?: string;
          recurrence?: "weekly" | "monthly" | "yearly" | "custom";
          custom_days?: number | null;
          expected_amount_paise: number;
          is_variable_amount?: boolean;
          next_renewal_date: string;
          account_id?: string | null;
          payment_channel?: PaymentChannel;
          status?: "active" | "paused" | "cancelled";
          is_shared?: boolean;
          visibility?: VisibilityMode;
          note?: string;
        };
        Update: {
          status?: "active" | "paused" | "cancelled";
          next_renewal_date?: string;
          expected_amount_paise?: number;
        };
        Relationships: [];
      };
      recurring_payment_logs: {
        Row: {
          id: string;
          recurring_id: string;
          owner_id: string;
          status: "confirmed" | "missed" | "skipped";
          paid_amount_paise: number;
          paid_at: string;
          linked_transaction_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          recurring_id: string;
          owner_id: string;
          status: "confirmed" | "missed" | "skipped";
          paid_amount_paise: number;
          paid_at?: string;
          linked_transaction_id?: string | null;
        };
        Update: never;
        Relationships: [];
      };
      orders: {
        Row: {
          id: string;
          workspace_id: string;
          created_by: string;
          order_category: "food_delivery" | "shopping" | "online_purchase" | "other";
          merchant: string;
          order_date: string;
          total_paise: number;
          items: unknown;
          orderer_id: string | null;
          payer_id: string | null;
          consumer_label: string;
          payment_channel: PaymentChannel;
          account_id: string | null;
          linked_transaction_id: string | null;
          note: string;
          visibility: VisibilityMode;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          created_by: string;
          order_category?: "food_delivery" | "shopping" | "online_purchase" | "other";
          merchant: string;
          order_date?: string;
          total_paise: number;
          items?: unknown;
          orderer_id?: string | null;
          payer_id?: string | null;
          consumer_label?: string;
          payment_channel?: PaymentChannel;
          account_id?: string | null;
          linked_transaction_id?: string | null;
          note?: string;
          visibility?: VisibilityMode;
        };
        Update: never;
        Relationships: [];
      };
      train_tickets: {
        Row: {
          id: string;
          workspace_id: string;
          created_by: string;
          journey_group: string;
          pnr: string;
          train_number: string;
          train_name: string;
          journey_date: string;
          from_station: string;
          to_station: string;
          travel_class: string;
          passenger_name: string;
          coach: string;
          berth: string;
          fare_paise: number;
          booking_status: "confirmed" | "rac" | "waitlisted" | "cancelled" | "refunded";
          booking_reference: string;
          booked_by_label: string;
          refund_paise: number;
          linked_transaction_id: string | null;
          attachment_path: string | null;
          visibility: VisibilityMode;
          note: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          created_by: string;
          journey_group?: string;
          pnr?: string;
          train_number?: string;
          train_name?: string;
          journey_date: string;
          from_station: string;
          to_station: string;
          travel_class?: string;
          passenger_name: string;
          coach?: string;
          berth?: string;
          fare_paise: number;
          booking_status?: "confirmed" | "rac" | "waitlisted" | "cancelled" | "refunded";
          booking_reference?: string;
          booked_by_label?: string;
          refund_paise?: number;
          linked_transaction_id?: string | null;
          attachment_path?: string | null;
          visibility?: VisibilityMode;
          note?: string;
        };
        Update: {
          booking_status?: "confirmed" | "rac" | "waitlisted" | "cancelled" | "refunded";
          refund_paise?: number;
        };
        Relationships: [];
      };
      attachments: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          entity_type: string;
          entity_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          visibility: VisibilityMode;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          entity_type: string;
          entity_id: string;
          storage_path: string;
          file_name: string;
          mime_type: string;
          size_bytes: number;
          visibility?: VisibilityMode;
        };
        Update: never;
        Relationships: [];
      };
      statement_imports: {
        Row: {
          id: string;
          workspace_id: string;
          owner_id: string;
          account_id: string | null;
          source_type:
            | "bank_csv"
            | "bank_pdf"
            | "excel"
            | "debit_card"
            | "phonepe"
            | "bhim"
            | "samsung_pay"
            | "whatsapp_pay"
            | "receipt_ocr"
            | "other";
          file_name: string;
          is_ocr: boolean;
          opening_balance_paise: number | null;
          closing_balance_paise: number | null;
          total_rows: number;
          duplicate_rows: number;
          confirmed_rows: number;
          created_at: string;
        };
        Insert: {
          id?: string;
          workspace_id: string;
          owner_id: string;
          account_id?: string | null;
          source_type?:
            | "bank_csv"
            | "bank_pdf"
            | "excel"
            | "debit_card"
            | "phonepe"
            | "bhim"
            | "samsung_pay"
            | "whatsapp_pay"
            | "receipt_ocr"
            | "other";
          file_name: string;
          is_ocr?: boolean;
          opening_balance_paise?: number | null;
          closing_balance_paise?: number | null;
          total_rows?: number;
          duplicate_rows?: number;
          confirmed_rows?: number;
        };
        Update: {
          confirmed_rows?: number;
        };
        Relationships: [];
      };
      import_review_items: {
        Row: {
          id: string;
          import_id: string;
          workspace_id: string;
          owner_id: string;
          account_id: string | null;
          occurred_at: string;
          transaction_type: TransactionType;
          payment_channel: PaymentChannel;
          amount_paise: number;
          merchant_or_source: string;
          description: string;
          reference_number: string;
          is_ocr_unverified: boolean;
          duplicate_of_tx_id: string | null;
          duplicate_reason: string;
          status: "pending_review" | "confirmed" | "duplicate_skipped" | "ignored";
          confirmed_tx_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          import_id: string;
          workspace_id: string;
          owner_id: string;
          account_id?: string | null;
          occurred_at: string;
          transaction_type?: TransactionType;
          payment_channel?: PaymentChannel;
          amount_paise: number;
          merchant_or_source?: string;
          description: string;
          reference_number?: string;
          is_ocr_unverified?: boolean;
          duplicate_of_tx_id?: string | null;
          duplicate_reason?: string;
          status?: "pending_review" | "confirmed" | "duplicate_skipped" | "ignored";
          confirmed_tx_id?: string | null;
        };
        Update: {
          status?: "pending_review" | "confirmed" | "duplicate_skipped" | "ignored";
          confirmed_tx_id?: string | null;
        };
        Relationships: [];
      };
    };
    Views: Record<string, never>;
    Functions: {
      create_workspace_with_owner: {
        Args: { p_name: string };
        Returns: string;
      };
      accept_workspace_invitation: {
        Args: { p_token: string };
        Returns: string;
      };
      is_workspace_member: {
        Args: { ws_id: string };
        Returns: boolean;
      };
      is_workspace_owner: {
        Args: { ws_id: string };
        Returns: boolean;
      };
      shares_workspace_with: {
        Args: { other_user_id: string };
        Returns: boolean;
      };
      recalculate_account_balance: {
        Args: { p_account_id: string };
        Returns: number;
      };
      create_transaction_atomic: {
        Args: {
          p_workspace_id: string;
          p_actual_payer_id: string;
          p_account_id: string | null;
          p_destination_account_id: string | null;
          p_payment_channel: PaymentChannel;
          p_transaction_type: TransactionType;
          p_amount_paise: number;
          p_occurred_at: string;
          p_category: string;
          p_merchant_or_source: string;
          p_description: string;
          p_note: string;
          p_reference_number: string;
          p_visibility: VisibilityMode;
          p_splits?: unknown;
        };
        Returns: string;
      };
      review_shared_transaction: {
        Args: {
          p_transaction_id: string;
          p_decision: TransactionStatus;
          p_comment?: string;
          p_account_id?: string | null;
        };
        Returns: undefined;
      };
      review_long_term_payment: {
        Args: {
          p_loan_id: string;
          p_decision: "approved" | "rejected";
          p_account_id?: string | null;
        };
        Returns: undefined;
      };
      request_shared_transaction_delete: {
        Args: {
          p_transaction_id: string;
          p_reason?: string;
        };
        Returns: string;
      };
      review_shared_transaction_delete: {
        Args: {
          p_transaction_id: string;
          p_approve: boolean;
        };
        Returns: string;
      };
      clear_workspace_financial_data: {
        Args: {
          p_workspace_id: string;
        };
        Returns: undefined;
      };
      clear_workspace_section: {
        Args: {
          p_workspace_id: string;
          p_section?: string;
        };
        Returns: undefined;
      };
      delete_personal_transaction_atomic: {
        Args: {
          p_transaction_id: string;
        };
        Returns: undefined;
      };
      unlock_personal_transaction: {
        Args: {
          p_transaction_id: string;
          p_reason: string;
        };
        Returns: string;
      };
      request_shared_transaction_unlock: {
        Args: {
          p_transaction_id: string;
          p_reason: string;
        };
        Returns: undefined;
      };
      review_shared_transaction_unlock: {
        Args: {
          p_transaction_id: string;
          p_approve: boolean;
        };
        Returns: undefined;
      };
      update_unlocked_transaction_atomic: {
        Args: {
          p_transaction_id: string;
          p_amount_paise: number;
          p_description: string;
          p_category?: string | null;
          p_note?: string | null;
        };
        Returns: undefined;
      };
      get_partner_settlement_accounts: {
        Args: {
          p_workspace_id: string;
        };
        Returns: Array<{
          id: string;
          label: string;
          account_kind: AccountKind;
        }>;
      };
      record_external_long_term_repayment_atomic: {
        Args: {
          p_external_payment_id: string;
          p_repayment_kind: RepaymentKind;
          p_amount_paise: number;
          p_account_id?: string | null;
          p_payment_channel?: PaymentChannel;
          p_note?: string;
        };
        Returns: string;
      };
      delete_external_long_term_payment_atomic: {
        Args: {
          p_external_payment_id: string;
        };
        Returns: undefined;
      };
      record_loan_repayment_atomic: {
        Args: {
          p_loan_id: string;
          p_repayment_kind: RepaymentKind;
          p_amount_paise: number;
          p_account_id: string | null;
          p_payment_channel: PaymentChannel;
          p_note?: string;
          p_destination_account_id?: string | null;
        };
        Returns: string;
      };
    };
    Enums: {
      visibility_mode: VisibilityMode;
      workspace_role: WorkspaceRole;
      invitation_status: InvitationStatus;
      account_kind: AccountKind;
      account_type: AccountType;
      account_status: AccountStatus;
      payment_channel: PaymentChannel;
      transaction_type: TransactionType;
      transaction_status: TransactionStatus;
      split_mode: SplitMode;
      loan_kind: LoanKind;
      loan_status: LoanStatus;
      repayment_kind: RepaymentKind;
    };
    CompositeTypes: Record<string, never>;
  };
}
