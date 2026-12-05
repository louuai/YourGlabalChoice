/**
 * DATABASE TYPES
 *
 * Shaped exactly like `supabase gen types typescript` output so it can be
 * replaced wholesale once a project exists:
 *
 *   npx supabase gen types typescript --project-id <id> --schema public \
 *     > src/types/database.ts
 *
 * It is hand-authored for now because no Supabase project has been created
 * yet — but it is generated-compatible, so regenerating overwrites this file
 * rather than conflicting with it. That is the "one source of truth" rule:
 * the SQL migrations define the schema, this mirrors them, and application
 * types in src/types/index.ts derive from here rather than restating it.
 */

export type Json = string | number | boolean | null | { [key: string]: Json } | Json[];

export type Database = {
  public: {
    Tables: {
      agencies: {
        Row: {
          id: string;
          name: string;
          legal_name: string;
          country: string;
          contact_email: string | null;
          contact_phone: string | null;
          status: Database['public']['Enums']['agency_status'];
          /** Revoked from `authenticated` at column level; admins read it via agency_commission_rate(). */
          commission_rate: number;
          contract_signed_at: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          legal_name: string;
          country: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          status?: Database['public']['Enums']['agency_status'];
          commission_rate?: number;
          contract_signed_at?: string | null;
        };
        Update: {
          name?: string;
          legal_name?: string;
          country?: string;
          contact_email?: string | null;
          contact_phone?: string | null;
          status?: Database['public']['Enums']['agency_status'];
          commission_rate?: number;
          contract_signed_at?: string | null;
        };
        Relationships: [];
      };
      profiles: {
        Row: {
          id: string;
          full_name: string | null;
          email: string;
          phone: string | null;
          avatar_url: string | null;
          role: Database['public']['Enums']['user_role'];
          agency_id: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id: string;
          email: string;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          role?: Database['public']['Enums']['user_role'];
          agency_id?: string | null;
        };
        Update: {
          email?: string;
          full_name?: string | null;
          phone?: string | null;
          avatar_url?: string | null;
          role?: Database['public']['Enums']['user_role'];
          agency_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'profiles_agency_id_fkey';
            columns: ['agency_id'];
            isOneToOne: false;
            referencedRelation: 'agencies';
            referencedColumns: ['id'];
          },
        ];
      };
      programs: {
        Row: {
          id: string;
          name: string;
          slug: string;
          degree: string | null;
          description: string | null;
          duration_years: number | null;
          language: string | null;
          is_active: boolean;
          /** Public URL. Marketing material — never a student document. */
          image_url: string | null;
          /** Display order, ascending. Ties fall back to name. */
          position: number;
          /**
           * Tuition for one academic year, as invoiced by the institute.
           * Null until the client supplies it — a program without a price
           * cannot have a payment recorded against it.
           */
          tuition_amount: number | null;
          /** ISO 4217. Defaults to USD; the receipt book is printed in dollars. */
          tuition_currency: string;
          /**
           * Academic category, from the enrolment contract. Null on rows that
           * predate the column — nothing guesses one.
           */
          level: Database['public']['Enums']['academic_level'] | null;
          /** The contract's "Speciality" line, where the course has one. */
          speciality: string | null;
          /** Overrides program_levels.company_fee. Null means inherit. */
          company_fee: number | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          name: string;
          slug: string;
          degree?: string | null;
          description?: string | null;
          duration_years?: number | null;
          language?: string | null;
          is_active?: boolean;
          image_url?: string | null;
          position?: number;
          tuition_amount?: number | null;
          tuition_currency?: string;
          level?: Database['public']['Enums']['academic_level'] | null;
          speciality?: string | null;
          company_fee?: number | null;
        };
        Update: {
          name?: string;
          slug?: string;
          degree?: string | null;
          description?: string | null;
          duration_years?: number | null;
          language?: string | null;
          is_active?: boolean;
          image_url?: string | null;
          position?: number;
          tuition_amount?: number | null;
          tuition_currency?: string;
          level?: Database['public']['Enums']['academic_level'] | null;
          speciality?: string | null;
          company_fee?: number | null;
        };
        Relationships: [];
      };
      /**
       * THE TARIFF PER ACADEMIC CATEGORY, seeded from the enrolment contract.
       *
       * Three rows, and only ever three: the primary key is the enum, and the
       * table carries no insert and no delete policy. A program overrides
       * these figures or inherits them; an opened payment account never
       * re-reads them.
       */
      program_levels: {
        Row: {
          level: Database['public']['Enums']['academic_level'];
          tuition_amount: number;
          tuition_currency: string;
          /** One-off, first year only. */
          company_fee: number;
          updated_at: string;
        };
        Insert: {
          level: Database['public']['Enums']['academic_level'];
          tuition_amount: number;
          tuition_currency?: string;
          company_fee?: number;
        };
        Update: {
          tuition_amount?: number;
          tuition_currency?: string;
          company_fee?: number;
        };
        Relationships: [];
      };
      /**
       * ONE MESSAGE ADDRESSED TO ONE PERSON.
       *
       * No Insert type is exposed, and that is deliberate: the table carries
       * no insert policy for any role, and every row is written by a
       * SECURITY DEFINER trigger. `read_at` is the only column
       * `authenticated` may update — enforced by a column-level GRANT, since
       * RLS cannot restrict columns.
       */
      notifications: {
        Row: {
          id: string;
          recipient_id: string;
          type: Database['public']['Enums']['notification_type'];
          payload: Record<string, string | null>;
          student_id: string | null;
          application_id: string | null;
          dedupe_key: string;
          read_at: string | null;
          created_at: string;
        };
        Insert: never;
        Update: { read_at?: string | null };
        Relationships: [];
      };
      students: {
        Row: {
          id: string;
          profile_id: string | null;
          full_name: string;
          email: string;
          phone: string | null;
          nationality: string | null;
          /** City of residence. Where they live, not which passport they hold. */
          city: string | null;
          date_of_birth: string | null;
          source: Database['public']['Enums']['student_source'];
          agency_id: string | null;
          status: Database['public']['Enums']['application_stage'];
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          profile_id?: string | null;
          full_name: string;
          email: string;
          phone?: string | null;
          nationality?: string | null;
          city?: string | null;
          date_of_birth?: string | null;
          source: Database['public']['Enums']['student_source'];
          agency_id?: string | null;
          status?: Database['public']['Enums']['application_stage'];
        };
        Update: {
          profile_id?: string | null;
          full_name?: string;
          email?: string;
          phone?: string | null;
          nationality?: string | null;
          city?: string | null;
          date_of_birth?: string | null;
          source?: Database['public']['Enums']['student_source'];
          agency_id?: string | null;
          status?: Database['public']['Enums']['application_stage'];
        };
        Relationships: [
          {
            foreignKeyName: 'students_agency_id_fkey';
            columns: ['agency_id'];
            isOneToOne: false;
            referencedRelation: 'agencies';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'students_profile_id_fkey';
            columns: ['profile_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      /**
       * Identity documents, separated from `students` so RLS can restrict them
       * to admins by row. A partner has no policy here at all.
       */
      student_identity: {
        Row: {
          student_id: string;
          passport_number: string;
          created_at: string;
          updated_at: string;
        };
        Insert: { student_id: string; passport_number: string };
        Update: { passport_number?: string };
        Relationships: [
          {
            foreignKeyName: 'student_identity_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: true;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
        ];
      };
      payment_accounts: {
        Row: {
          application_id: string;
          /** numeric(12,2). Reaches JS as a number; never a float in the DB. */
          total_due: number;
          currency: string;
          note: string | null;
          opened_by: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          application_id: string;
          total_due: number;
          currency: string;
          note?: string | null;
          opened_by?: string | null;
          created_at?: string;
        };
        Update: {
          total_due?: number;
          currency?: string;
          note?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'payment_accounts_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: true;
            referencedRelation: 'applications';
            referencedColumns: ['id'];
          },
        ];
      };
      payments: {
        Row: {
          id: string;
          application_id: string;
          /** Assigned by payments_before_insert(). Never supplied by a caller. */
          sequence: number;
          amount: number;
          currency: string;
          method: Database['public']['Enums']['payment_method'];
          /** ISO date. When the money arrived, as opposed to recorded_at. */
          paid_on: string;
          reference: string | null;
          note: string | null;
          /**
           * The receipt's frozen snapshot. Derived by the insert trigger from
           * stored rows — a caller that could set these could print any figure.
           */
          total_due_at_payment: number;
          paid_after: number;
          balance_after: number;
          recorded_at: string;
          recorded_by: string | null;
        };
        /**
         * `sequence` and the three snapshot columns are `not null` in the
         * schema, so an INSERT has to name them — the trigger then overwrites
         * whatever was supplied. They are typed as required for that reason.
         */
        Insert: {
          application_id: string;
          sequence: number;
          amount: number;
          currency: string;
          method: Database['public']['Enums']['payment_method'];
          paid_on: string;
          reference?: string | null;
          note?: string | null;
          total_due_at_payment: number;
          paid_after: number;
          balance_after: number;
          recorded_by?: string | null;
        };
        /** Append-only. `payments_append_only` refuses every UPDATE. */
        Update: never;
        Relationships: [
          {
            foreignKeyName: 'payments_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: false;
            referencedRelation: 'payment_accounts';
            referencedColumns: ['application_id'];
          },
        ];
      };
      applications: {
        Row: {
          id: string;
          /** Generated by a database default. Never supplied by the client. */
          reference: string;
          student_id: string;
          program_id: string | null;
          stage: Database['public']['Enums']['application_stage'];
          /**
           * The applicant's academic situation, stated at intake.
           *
           * Decides which documents the dossier requires. Deliberately NOT
           * inferred from the uploads on file — see the migration header for
           * why that inference was circular.
           */
          education_background: Database['public']['Enums']['education_background'];
          submitted_at: string | null;
          decided_at: string | null;
          /** Only the two states the lifecycle cannot derive. */
          case_stage_override: 'admission_review' | 'additional_information_required' | null;
          case_override_note: string | null;
          case_override_at: string | null;
          travel_started_at: string | null;
          departed_at: string | null;
          /**
           * The payment that opens travel. All five move together —
           * `applications_payment_complete_ck` refuses any partial set — and
           * the amount is COPIED from the program price rather than re-read,
           * so a later price change cannot rewrite an issued receipt.
           */
          payment_received_at: string | null;
          payment_amount: number | null;
          payment_currency: string | null;
          payment_method: Database['public']['Enums']['payment_method'] | null;
          payment_recorded_by: string | null;
          payment_reference: string | null;
          /**
           * THE CONTRACT WORKFLOW.
           *
           * Five states mirroring the five the admission letter carries. They
           * live here rather than on a `contracts` table because what they
           * record is WORKFLOW STATE, not a document — the same category as
           * `travel_started_at` below. See
           * `20261801000000_contract_workflow.sql` for the full reasoning and
           * for what moves when `public.contracts` arrives.
           *
           * `contract_confirmed_at` is the gate on travel:
           * `applications_travel_order_ck` refuses `travel_started_at` without
           * it.
           */
          contract_generated_at: string | null;
          contract_ycg_signed_at: string | null;
          contract_ycg_signed_by: string | null;
          contract_sent_to_student_at: string | null;
          contract_student_signed_at: string | null;
          contract_confirmed_at: string | null;
          contract_confirmed_by: string | null;
          /** Private object key for the returned signed contract. Never a URL. */
          contract_signed_storage_path: string | null;
          contract_signed_file_name: string | null;
          contract_signed_mime_type: string | null;
          created_at: string;
          updated_at: string;
        };
        /** `reference` is intentionally absent: it comes from a database default. */
        Insert: {
          id?: string;
          student_id: string;
          program_id?: string | null;
          stage?: Database['public']['Enums']['application_stage'];
          education_background?: Database['public']['Enums']['education_background'];
          submitted_at?: string | null;
          decided_at?: string | null;
          case_stage_override?: 'admission_review' | 'additional_information_required' | null;
          case_override_note?: string | null;
          case_override_at?: string | null;
          travel_started_at?: string | null;
          departed_at?: string | null;
          payment_received_at?: string | null;
          payment_amount?: number | null;
          payment_currency?: string | null;
          payment_method?: Database['public']['Enums']['payment_method'] | null;
          payment_recorded_by?: string | null;
          payment_reference?: string | null;
          contract_generated_at?: string | null;
          contract_ycg_signed_at?: string | null;
          contract_ycg_signed_by?: string | null;
          contract_sent_to_student_at?: string | null;
          contract_student_signed_at?: string | null;
          contract_confirmed_at?: string | null;
          contract_confirmed_by?: string | null;
          contract_signed_storage_path?: string | null;
          contract_signed_file_name?: string | null;
          contract_signed_mime_type?: string | null;
        };
        Update: {
          student_id?: string;
          program_id?: string | null;
          stage?: Database['public']['Enums']['application_stage'];
          education_background?: Database['public']['Enums']['education_background'];
          submitted_at?: string | null;
          decided_at?: string | null;
          case_stage_override?: 'admission_review' | 'additional_information_required' | null;
          case_override_note?: string | null;
          case_override_at?: string | null;
          travel_started_at?: string | null;
          departed_at?: string | null;
          payment_received_at?: string | null;
          payment_amount?: number | null;
          payment_currency?: string | null;
          payment_method?: Database['public']['Enums']['payment_method'] | null;
          payment_recorded_by?: string | null;
          payment_reference?: string | null;
          contract_generated_at?: string | null;
          contract_ycg_signed_at?: string | null;
          contract_ycg_signed_by?: string | null;
          contract_sent_to_student_at?: string | null;
          contract_student_signed_at?: string | null;
          contract_confirmed_at?: string | null;
          contract_confirmed_by?: string | null;
          contract_signed_storage_path?: string | null;
          contract_signed_file_name?: string | null;
          contract_signed_mime_type?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'applications_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'applications_program_id_fkey';
            columns: ['program_id'];
            isOneToOne: false;
            referencedRelation: 'programs';
            referencedColumns: ['id'];
          },
        ];
      };
      application_events: {
        Row: {
          id: string;
          application_id: string;
          stage: Database['public']['Enums']['application_stage'];
          note: string | null;
          actor_id: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          application_id: string;
          stage: Database['public']['Enums']['application_stage'];
          note?: string | null;
          actor_id?: string | null;
        };
        /** Append-only: no UPDATE policy exists, and a trigger blocks it. */
        Update: Record<string, never>;
        Relationships: [
          {
            foreignKeyName: 'application_events_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: false;
            referencedRelation: 'applications';
            referencedColumns: ['id'];
          },
        ];
      };
      documents: {
        Row: {
          id: string;
          student_id: string;
          application_id: string | null;
          kind: Database['public']['Enums']['document_kind'];
          status: Database['public']['Enums']['document_status'];
          /** Private storage object key, never a URL. */
          storage_path: string;
          file_name: string;
          size_bytes: number;
          mime_type: string;
          uploaded_by: string | null;
          reviewed_by: string | null;
          /** Set by the documents_reviewed_at trigger, never by the client. */
          reviewed_at: string | null;
          rejection_reason: string | null;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          id?: string;
          student_id: string;
          application_id?: string | null;
          kind: Database['public']['Enums']['document_kind'];
          status?: Database['public']['Enums']['document_status'];
          storage_path: string;
          file_name: string;
          size_bytes: number;
          mime_type: string;
          uploaded_by?: string | null;
        };
        Update: {
          application_id?: string | null;
          kind?: Database['public']['Enums']['document_kind'];
          status?: Database['public']['Enums']['document_status'];
          file_name?: string;
          reviewed_by?: string | null;
          reviewed_at?: string | null;
          rejection_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'documents_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'documents_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: false;
            referencedRelation: 'applications';
            referencedColumns: ['id'];
          },
        ];
      };
      admission_letters: {
        Row: {
          id: string;
          reference: string;
          student_id: string;
          application_id: string;
          program_id: string | null;
          academic_year: string | null;
          status: Database['public']['Enums']['letter_status'];
          issued_at: string | null;
          revoked_at: string | null;
          /** Scanned/visual signature by YCG — NOT a cryptographic one. */
          ycg_signed_at: string | null;
          ycg_signed_by: string | null;
          sent_to_student_at: string | null;
          student_signed_at: string | null;
          /** Private object key for the returned signed letter. Never a URL. */
          signed_storage_path: string | null;
          signed_file_name: string | null;
          signed_mime_type: string | null;
          admission_confirmed_at: string | null;
          admission_confirmed_by: string | null;
          pdf_path: string | null;
          created_at: string;
          updated_at: string;
        };
        /** `reference` is intentionally absent: it comes from a database default. */
        Insert: {
          id?: string;
          student_id: string;
          application_id: string;
          program_id?: string | null;
          academic_year?: string | null;
          status?: Database['public']['Enums']['letter_status'];
          pdf_path?: string | null;
        };
        Update: {
          program_id?: string | null;
          academic_year?: string | null;
          status?: Database['public']['Enums']['letter_status'];
          pdf_path?: string | null;
          issued_at?: string | null;
          revoked_at?: string | null;
          ycg_signed_at?: string | null;
          ycg_signed_by?: string | null;
          sent_to_student_at?: string | null;
          student_signed_at?: string | null;
          signed_storage_path?: string | null;
          signed_file_name?: string | null;
          signed_mime_type?: string | null;
          admission_confirmed_at?: string | null;
          admission_confirmed_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'admission_letters_student_id_fkey';
            columns: ['student_id'];
            isOneToOne: false;
            referencedRelation: 'students';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'admission_letters_application_id_fkey';
            columns: ['application_id'];
            isOneToOne: false;
            referencedRelation: 'applications';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'admission_letters_program_id_fkey';
            columns: ['program_id'];
            isOneToOne: false;
            referencedRelation: 'programs';
            referencedColumns: ['id'];
          },
        ];
      };
      verification_tokens: {
        Row: {
          id: string;
          letter_id: string;
          token_hash: string;
          expires_at: string | null;
          revoked_at: string | null;
          created_at: string;
        };
        Insert: {
          id?: string;
          letter_id: string;
          token_hash: string;
          expires_at?: string | null;
        };
        Update: { revoked_at?: string | null };
        Relationships: [
          {
            foreignKeyName: 'verification_tokens_letter_id_fkey';
            columns: ['letter_id'];
            isOneToOne: false;
            referencedRelation: 'admission_letters';
            referencedColumns: ['id'];
          },
        ];
      };
      audit_logs: {
        Row: {
          id: string;
          actor_id: string | null;
          action: string;
          entity_type: string;
          entity_id: string | null;
          metadata: Json;
          created_at: string;
        };
        /** Written only by the write_audit() SECURITY DEFINER function. */
        Insert: Record<string, never>;
        Update: Record<string, never>;
        Relationships: [];
      };
    };
    Views: { [key: string]: never };
    Functions: {
      verify_letter: {
        Args: { p_token: string };
        Returns: {
          reference: string;
          student_name: string;
          program_name: string | null;
          academic_year: string | null;
          status: Database['public']['Enums']['letter_status'];
          issued_at: string | null;
        }[];
      };
      assign_role: {
        Args: {
          p_user_id: string;
          p_role: Database['public']['Enums']['user_role'];
          p_agency_id?: string | null;
        };
        Returns: void;
      };
      agency_commission_rate: {
        Args: { p_agency_id: string };
        Returns: number | null;
      };
      /**
       * Self-service partner registration.
       *
       * Takes NO arguments and acts only on `auth.uid()`, so it can never be
       * asked about another account. Reads the agency draft the applicant
       * supplied at signup, creates a NEW agency with `status = 'pending'`, and
       * sets the caller to `partner` — both values written as literals, never
       * read from the draft.
       *
       * Returns the new agency's id, or null when there is nothing to do: no
       * draft, or an account that is already attached to an agency. The null
       * case is why `signIn` can call it unconditionally for any unattached
       * account without treating the ordinary student signup as an error.
       */
      register_partner_agency: {
        Args: Record<string, never>;
        Returns: string | null;
      };
      /**
       * The caller's own agency name and status, for the pending/suspended
       * notice on the partner dashboard.
       *
       * Exists because `agencies_select_own` is gated on `is_active_partner()`,
       * so a pending or suspended partner cannot read their own agency row —
       * correct for data, useless for a status screen. Returns only these two
       * non-sensitive fields and cannot be asked about another agency.
       */
      my_agency_status: {
        Args: Record<string, never>;
        Returns: { agency_name: string; agency_status: Database['public']['Enums']['agency_status'] }[];
      };
      /**
       * Membership of one agency, joined to `auth.users` for `last_sign_in_at`
       * — the one field a user-management screen needs and PostgREST cannot
       * reach.
       *
       * Authorization lives inside the function: an admin for any agency, an
       * ACTIVE partner for their own only. A partner passing another agency's
       * id gets the empty set rather than an error, so the staffing of a rival
       * agency is not inferable from a status code.
       */
      agency_users: {
        Args: { p_agency_id: string };
        Returns: {
          id: string;
          full_name: string | null;
          email: string;
          phone: string | null;
          role: Database['public']['Enums']['user_role'];
          created_at: string;
          last_sign_in_at: string | null;
        }[];
      };
      /**
       * Admin-only resolution of an email address to an account, with the
       * agency it currently belongs to — so an admin is warned before moving
       * somebody out of another agency.
       *
       * Returns an empty set for an unknown address rather than raising, so it
       * cannot be used to enumerate which addresses have accounts.
       */
      lookup_user_by_email: {
        Args: { p_email: string };
        Returns: {
          id: string;
          full_name: string | null;
          email: string;
          role: Database['public']['Enums']['user_role'];
          agency_id: string | null;
          agency_name: string | null;
          created_at: string;
          last_sign_in_at: string | null;
        }[];
      };
      /**
       * Mints the verification reference, stores only its SHA-256, and flips
       * the letter draft -> issued in one transaction.
       */
      issue_admission_letter: {
        Args: { letter_id: string };
        /** The raw reference. Readable exactly once, never stored. */
        Returns: string;
      };
      revoke_admission_letter: {
        Args: { letter_id: string };
        Returns: undefined;
      };
      /** Anonymous. At most one row, and nothing sensitive in it. */
      verify_admission_letter: {
        Args: { raw_reference: string };
        Returns: {
          status: string;
          reference: string;
          student_name: string;
          program_name: string | null;
          academic_year: string | null;
          issued_at: string | null;
        }[];
      };
      /**
       * The only write an anonymous visitor may perform. SECURITY DEFINER, one
       * transaction; assigns source, agency, stage and reference itself.
       */
      submit_application: {
        Args: {
          p_full_name: string;
          p_email: string;
          p_phone: string;
          p_nationality: string;
          p_city: string;
          p_date_of_birth: string;
          p_passport_number: string;
          p_education_background: Database['public']['Enums']['education_background'];
          p_program_id: string;
          p_documents: Json;
        };
        Returns: { student_id: string; application_id: string; reference: string }[];
      };
      /**
       * Agency intake. Same arguments as `submit_application` — note what is
       * still ABSENT: there is no agency parameter. The function reads the
       * caller's own agency from `current_agency_id()` and refuses anyone who
       * is not an ACTIVE partner.
       */
      submit_partner_application: {
        Args: {
          p_full_name: string;
          p_email: string;
          p_phone: string;
          p_nationality: string;
          p_city: string;
          p_date_of_birth: string;
          p_passport_number: string;
          p_education_background: Database['public']['Enums']['education_background'];
          p_program_id: string;
          p_documents: Json;
        };
        Returns: { student_id: string; application_id: string; reference: string }[];
      };
      /** Admin-only accessor for the column-locked passport number. */
      student_passport_number: {
        Args: { p_student_id: string };
        Returns: string | null;
      };
      generate_verification_reference: {
        Args: Record<string, never>;
        Returns: string;
      };
    };
    Enums: {
      user_role: 'admin' | 'partner' | 'student';
      agency_status: 'pending' | 'active' | 'suspended';
      student_source: 'direct' | 'agency';
      application_stage:
        | 'lead'
        | 'documents_pending'
        | 'under_review'
        | 'admitted'
        | 'letter_issued'
        | 'visa_processing'
        | 'arrived'
        | 'rejected'
        | 'withdrawn';
      document_kind:
        | 'passport'
        | 'diploma'
        | 'transcript'
        | 'photo'
        | 'medical_certificate'
        | 'contract'
        | 'baccalaureate' | 'university_records' | 'other';
      document_status: 'pending' | 'approved' | 'rejected';
      letter_status: 'draft' | 'issued' | 'revoked';
      education_background: 'first_year' | 'transfer';
      /** The three academic categories named in the YCG enrolment contract. */
      academic_level: 'bachelor' | 'clinical_residency' | 'master';
      /** The six events worth telling somebody about. */
      notification_type:
        | 'application_submitted'
        | 'document_uploaded'
        | 'document_approved'
        | 'document_rejected'
        | 'application_stage_changed'
        | 'agency_status_changed';
      /** The four boxes on the paper receipt, and nothing else. */
      payment_method: 'cash' | 'check' | 'credit_card' | 'money_order';
    };
    CompositeTypes: { [key: string]: never };
  };
};

/* Convenience aliases so features never spell out the deep index type. */
export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row'];
export type Inserts<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Insert'];
export type Updates<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Update'];
export type Enums<T extends keyof Database['public']['Enums']> =
  Database['public']['Enums'][T];
