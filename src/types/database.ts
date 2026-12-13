// Generated from askedfor-dev with supabase gen types, then corrected by hand where the generator
// cannot see the schema: it types every function argument as non-null and every view column as
// nullable. Re-apply these after each regeneration: competitors.name_key is generated (never
// written); feed_items columns from non-null table columns are non-null; first_linked_product can
// return null; these arguments accept null: ingest_post.p_community, llm_begin_call.p_product_id and
// p_task_daily_calls, llm_finish_call.p_product_id, llm_usage_since.p_product_id and p_task,
// remove_and_suppress.p_external_id, start_product_draft.p_url, create_ai_audit.p_email.

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      ai_audit_cache: {
        Row: {
          asked_at: string
          engine: string
          question_hash: string
          result: Json
        }
        Insert: {
          asked_at: string
          engine: string
          question_hash: string
          result: Json
        }
        Update: {
          asked_at?: string
          engine?: string
          question_hash?: string
          result?: Json
        }
        Relationships: []
      }
      ai_audit_counters: {
        Row: {
          day: string
          key: string
          n: number
          scope: string
        }
        Insert: {
          day: string
          key: string
          n?: number
          scope: string
        }
        Update: {
          day?: string
          key?: string
          n?: number
          scope?: string
        }
        Relationships: []
      }
      ai_audit_run_queue: {
        Row: {
          audit_id: string
          batch_id: string | null
          created_at: string
          due_day: string
          finished_at: string | null
          id: string
          owner_id: string
          reservation_id: string | null
          status: string
          submitted_at: string | null
          trigger: string
        }
        Insert: {
          audit_id: string
          batch_id?: string | null
          created_at?: string
          due_day: string
          finished_at?: string | null
          id?: string
          owner_id: string
          reservation_id?: string | null
          status?: string
          submitted_at?: string | null
          trigger: string
        }
        Update: {
          audit_id?: string
          batch_id?: string | null
          created_at?: string
          due_day?: string
          finished_at?: string | null
          id?: string
          owner_id?: string
          reservation_id?: string | null
          status?: string
          submitted_at?: string | null
          trigger?: string
        }
        Relationships: []
      }
      ai_audit_runs: {
        Row: {
          audit_id: string
          brand_counts: Json
          created_at: string
          id: string
          owner_id: string
          per_question: Json
          queue_id: string | null
          questions_asked: number
          questions_where_named: number
          run_at: string
          trigger: string
        }
        Insert: {
          audit_id: string
          brand_counts: Json
          created_at?: string
          id?: string
          owner_id: string
          per_question?: Json
          queue_id?: string | null
          questions_asked: number
          questions_where_named: number
          run_at: string
          trigger: string
        }
        Update: {
          audit_id?: string
          brand_counts?: Json
          created_at?: string
          id?: string
          owner_id?: string
          per_question?: Json
          queue_id?: string | null
          questions_asked?: number
          questions_where_named?: number
          run_at?: string
          trigger?: string
        }
        Relationships: []
      }
      ai_audit_customers: {
        Row: {
          audit_id: string
          community: string | null
          created_at: string
          delete_after: string
          excerpt: string
          id: string
          position: number
          posted_at: string
          reason: string
          url: string
        }
        Insert: {
          audit_id: string
          community?: string | null
          created_at?: string
          delete_after?: string
          excerpt: string
          id?: string
          position: number
          posted_at: string
          reason: string
          url: string
        }
        Update: {
          audit_id?: string
          community?: string | null
          created_at?: string
          delete_after?: string
          excerpt?: string
          id?: string
          position?: number
          posted_at?: string
          reason?: string
          url?: string
        }
        Relationships: []
      }
      ai_audits: {
        Row: {
          brand: string | null
          claimed_at: string | null
          created_at: string
          customers_checked_at: string | null
          customers_handle: string | null
          customers_started_at: string | null
          customers_state: string | null
          delete_after: string | null
          domain: string
          email: string | null
          id: string
          ip_hash: string | null
          owner_id: string | null
          questions: Json
          result: Json | null
          run_at: string | null
          status: string
          token: string
          url: string
        }
        Insert: {
          brand?: string | null
          claimed_at?: string | null
          created_at?: string
          customers_checked_at?: string | null
          customers_handle?: string | null
          customers_started_at?: string | null
          customers_state?: string | null
          delete_after?: string | null
          domain: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          owner_id?: string | null
          questions?: Json
          result?: Json | null
          run_at?: string | null
          status?: string
          token: string
          url: string
        }
        Update: {
          brand?: string | null
          claimed_at?: string | null
          created_at?: string
          customers_checked_at?: string | null
          customers_handle?: string | null
          customers_started_at?: string | null
          customers_state?: string | null
          delete_after?: string | null
          domain?: string
          email?: string | null
          id?: string
          ip_hash?: string | null
          owner_id?: string | null
          questions?: Json
          result?: Json | null
          run_at?: string | null
          status?: string
          token?: string
          url?: string
        }
        Relationships: []
      }
      audit_log: {
        Row: {
          action: string
          actor: string
          at: string
          id: number
          target: string | null
        }
        Insert: {
          action: string
          actor: string
          at?: string
          id?: never
          target?: string | null
        }
        Update: {
          action?: string
          actor?: string
          at?: string
          id?: never
          target?: string | null
        }
        Relationships: []
      }
      billing_events: {
        Row: {
          processed_at: string | null
          received_at: string
          stripe_event_id: string
          type: string
        }
        Insert: {
          processed_at?: string | null
          received_at?: string
          stripe_event_id: string
          type: string
        }
        Update: {
          processed_at?: string | null
          received_at?: string
          stripe_event_id?: string
          type?: string
        }
        Relationships: []
      }
      competitors: {
        Row: {
          aliases: string[]
          created_at: string
          domain: string | null
          id: string
          name: string
          name_key: string | null
          origin: string
          product_id: string
        }
        Insert: {
          aliases?: string[]
          created_at?: string
          domain?: string | null
          id?: string
          name: string
          name_key?: never
          origin?: string
          product_id: string
        }
        Update: {
          aliases?: string[]
          created_at?: string
          domain?: string | null
          id?: string
          name?: string
          name_key?: never
          origin?: string
          product_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "competitors_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      customer_marks: {
        Row: {
          created_at: string
          currency: string | null
          id: string
          product_id: string
          product_post_id: string | null
          revenue_minor: number | null
          tracked_link_id: string | null
        }
        Insert: {
          created_at?: string
          currency?: string | null
          id?: string
          product_id: string
          product_post_id?: string | null
          revenue_minor?: number | null
          tracked_link_id?: string | null
        }
        Update: {
          created_at?: string
          currency?: string | null
          id?: string
          product_id?: string
          product_post_id?: string | null
          revenue_minor?: number | null
          tracked_link_id?: string | null
        }
        Relationships: []
      }
      link_clicks: {
        Row: {
          day: string
          link_id: string
          n: number
        }
        Insert: {
          day: string
          link_id: string
          n?: number
        }
        Update: {
          day?: string
          link_id?: string
          n?: number
        }
        Relationships: []
      }
      tracked_links: {
        Row: {
          code: string
          created_at: string
          destination: string
          id: string
          label: string | null
          platform: string | null
          product_id: string
        }
        Insert: {
          code?: string
          created_at?: string
          destination: string
          id?: string
          label?: string | null
          platform?: string | null
          product_id: string
        }
        Update: {
          code?: string
          created_at?: string
          destination?: string
          id?: string
          label?: string | null
          platform?: string | null
          product_id?: string
        }
        Relationships: []
      }
      events: {
        Row: {
          at: string
          id: number
          name: string
          props: Json
          user_id: string | null
        }
        Insert: {
          at?: string
          id?: never
          name: string
          props?: Json
          user_id?: string | null
        }
        Update: {
          at?: string
          id?: never
          name?: string
          props?: Json
          user_id?: string | null
        }
        Relationships: []
      }
      jobs: {
        Row: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          finished_at: string | null
          id: string
          kind: string
          last_error: string | null
          locked_until: string | null
          payload: Json
          product_id: string | null
          run_after: string
          source: string | null
          status: string
          updated_at: string
        }
        Insert: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          finished_at?: string | null
          id?: string
          kind: string
          last_error?: string | null
          locked_until?: string | null
          payload?: Json
          product_id?: string | null
          run_after?: string
          source?: string | null
          status?: string
          updated_at?: string
        }
        Update: {
          attempts?: number
          created_at?: string
          dedupe_key?: string | null
          finished_at?: string | null
          id?: string
          kind?: string
          last_error?: string | null
          locked_until?: string | null
          payload?: Json
          product_id?: string | null
          run_after?: string
          source?: string | null
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "jobs_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      llm_reservations: {
        Row: {
          created_at: string
          expires_at: string
          id: string
          product_id: string | null
          reserve_usd: number
          task: string
        }
        Insert: {
          created_at: string
          expires_at: string
          id?: string
          product_id?: string | null
          reserve_usd: number
          task: string
        }
        Update: {
          created_at?: string
          expires_at?: string
          id?: string
          product_id?: string | null
          reserve_usd?: number
          task?: string
        }
        Relationships: [
          {
            foreignKeyName: "llm_reservations_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      llm_usage: {
        Row: {
          cache_read_tokens: number
          cache_write_tokens: number
          cost_usd: number
          created_at: string
          id: number
          input_tokens: number
          model: string
          output_tokens: number
          product_id: string | null
          task: string
        }
        Insert: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          cost_usd: number
          created_at?: string
          id?: never
          input_tokens: number
          model: string
          output_tokens: number
          product_id?: string | null
          task: string
        }
        Update: {
          cache_read_tokens?: number
          cache_write_tokens?: number
          cost_usd?: number
          created_at?: string
          id?: never
          input_tokens?: number
          model?: string
          output_tokens?: number
          product_id?: string | null
          task?: string
        }
        Relationships: [
          {
            foreignKeyName: "llm_usage_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      posts: {
        Row: {
          author_handle: string | null
          author_hash: string
          collected_at: string
          community: string | null
          delete_after: string
          excerpt: string
          external_id: string
          id: string
          posted_at: string
          source: string
          url: string
        }
        Insert: {
          author_handle?: string | null
          author_hash: string
          collected_at?: string
          community?: string | null
          delete_after?: string
          excerpt: string
          external_id: string
          id?: string
          posted_at: string
          source: string
          url: string
        }
        Update: {
          author_handle?: string | null
          author_hash?: string
          collected_at?: string
          community?: string | null
          delete_after?: string
          excerpt?: string
          external_id?: string
          id?: string
          posted_at?: string
          source?: string
          url?: string
        }
        Relationships: []
      }
      product_posts: {
        Row: {
          category: string
          competitor_id: string | null
          created_at: string
          highlight_end: number | null
          highlight_start: number | null
          id: string
          post_id: string
          product_id: string
          reason: string
          relevance: number
          rival_issue: string | null
          rival_sentiment: string | null
          rival_summary: string | null
          state: string
          switching: boolean
          rival_intent: string | null
          rival_intent_score: number | null
          term_id: string | null
          tool_mentioned: string | null
          updated_at: string
        }
        Insert: {
          category: string
          competitor_id?: string | null
          created_at?: string
          highlight_end?: number | null
          highlight_start?: number | null
          id?: string
          post_id: string
          product_id: string
          reason: string
          relevance: number
          rival_issue?: string | null
          rival_sentiment?: string | null
          rival_summary?: string | null
          state?: string
          switching?: boolean
          rival_intent?: string | null
          rival_intent_score?: number | null
          term_id?: string | null
          tool_mentioned?: string | null
          updated_at?: string
        }
        Update: {
          category?: string
          competitor_id?: string | null
          created_at?: string
          highlight_end?: number | null
          highlight_start?: number | null
          id?: string
          post_id?: string
          product_id?: string
          reason?: string
          relevance?: number
          rival_issue?: string | null
          rival_sentiment?: string | null
          rival_summary?: string | null
          state?: string
          switching?: boolean
          rival_intent?: string | null
          rival_intent_score?: number | null
          term_id?: string | null
          tool_mentioned?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_posts_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "competitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_posts_post_id_fkey"
            columns: ["post_id"]
            isOneToOne: false
            referencedRelation: "posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_posts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_posts_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "search_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          audience: string | null
          confirmed_at: string | null
          created_at: string
          description: string | null
          id: string
          name: string
          one_liner: string | null
          owner_id: string
          relevance_threshold: number
          status: string
          switch_alerts: boolean
          subreddits: string[]
          updated_at: string
          url: string | null
        }
        Insert: {
          audience?: string | null
          confirmed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name: string
          one_liner?: string | null
          owner_id: string
          relevance_threshold?: number
          status?: string
          switch_alerts?: boolean
          subreddits?: string[]
          updated_at?: string
          url?: string | null
        }
        Update: {
          audience?: string | null
          confirmed_at?: string | null
          created_at?: string
          description?: string | null
          id?: string
          name?: string
          one_liner?: string | null
          owner_id?: string
          relevance_threshold?: number
          status?: string
          switch_alerts?: boolean
          subreddits?: string[]
          updated_at?: string
          url?: string | null
        }
        Relationships: []
      }
      profiles: {
        Row: {
          billing_event_at: string | null
          cancel_at_period_end: boolean
          created_at: string
          current_period_end: string | null
          email_daily: boolean
          email_weekly: boolean
          id: string
          is_admin: boolean
          marketing_opt_in: boolean
          marketing_opt_in_at: string | null
          plan: string
          service_consent_at: string | null
          stripe_customer_id: string | null
          stripe_subscription_id: string | null
          subscription_status: string | null
          terms_accepted_at: string | null
          trial_end: string | null
          trial_reminder_sent_at: string | null
          updated_at: string
        }
        Insert: {
          billing_event_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          email_daily?: boolean
          email_weekly?: boolean
          id: string
          is_admin?: boolean
          marketing_opt_in?: boolean
          marketing_opt_in_at?: string | null
          plan?: string
          service_consent_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string | null
          terms_accepted_at?: string | null
          trial_end?: string | null
          trial_reminder_sent_at?: string | null
          updated_at?: string
        }
        Update: {
          billing_event_at?: string | null
          cancel_at_period_end?: boolean
          created_at?: string
          current_period_end?: string | null
          email_daily?: boolean
          email_weekly?: boolean
          id?: string
          is_admin?: boolean
          marketing_opt_in?: boolean
          marketing_opt_in_at?: string | null
          plan?: string
          service_consent_at?: string | null
          stripe_customer_id?: string | null
          stripe_subscription_id?: string | null
          subscription_status?: string | null
          terms_accepted_at?: string | null
          trial_end?: string | null
          trial_reminder_sent_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      reply_drafts: {
        Row: {
          created_at: string
          draft_text: string
          final_text: string | null
          id: string
          platform: string
          product_id: string
          product_post_id: string | null
          sent_at: string | null
          status: string
        }
        Insert: {
          created_at?: string
          draft_text: string
          final_text?: string | null
          id?: string
          platform: string
          product_id: string
          product_post_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Update: {
          created_at?: string
          draft_text?: string
          final_text?: string | null
          id?: string
          platform?: string
          product_id?: string
          product_post_id?: string | null
          sent_at?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "reply_drafts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reply_drafts_product_post_id_fkey"
            columns: ["product_post_id"]
            isOneToOne: false
            referencedRelation: "product_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reply_drafts_product_post_id_fkey"
            columns: ["product_post_id"]
            isOneToOne: false
            referencedRelation: "feed_items"
            referencedColumns: ["id"]
          },
        ]
      }
      rival_feedback: {
        Row: {
          competitor_id: string | null
          correct_intent: string
          created_at: string
          id: string
          labeled_intent: string
          product_id: string
          product_post_id: string | null
          summary: string
        }
        Insert: {
          competitor_id?: string | null
          correct_intent: string
          created_at?: string
          id?: string
          labeled_intent: string
          product_id: string
          product_post_id?: string | null
          summary: string
        }
        Update: {
          competitor_id?: string | null
          correct_intent?: string
          created_at?: string
          id?: string
          labeled_intent?: string
          product_id?: string
          product_post_id?: string | null
          summary?: string
        }
        Relationships: [
          {
            foreignKeyName: "rival_feedback_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rival_feedback_product_post_id_fkey"
            columns: ["product_post_id"]
            isOneToOne: true
            referencedRelation: "product_posts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "rival_feedback_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "competitors"
            referencedColumns: ["id"]
          },
        ]
      }
      removal_requests: {
        Row: {
          contact_email: string
          created_at: string
          details: string | null
          due_at: string
          handled_at: string | null
          id: string
          ip_hash: string | null
          link_or_handle: string
          source: string | null
          status: string
          target_at: string
          updated_at: string
        }
        Insert: {
          contact_email: string
          created_at?: string
          details?: string | null
          due_at?: string
          handled_at?: string | null
          id?: string
          ip_hash?: string | null
          link_or_handle: string
          source?: string | null
          status?: string
          target_at?: string
          updated_at?: string
        }
        Update: {
          contact_email?: string
          created_at?: string
          details?: string | null
          due_at?: string
          handled_at?: string | null
          id?: string
          ip_hash?: string | null
          link_or_handle?: string
          source?: string | null
          status?: string
          target_at?: string
          updated_at?: string
        }
        Relationships: []
      }
      search_terms: {
        Row: {
          active: boolean
          created_at: string
          id: string
          intent: string
          product_id: string
          term: string
        }
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          intent?: string
          product_id: string
          term: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          intent?: string
          product_id?: string
          term?: string
        }
        Relationships: [
          {
            foreignKeyName: "search_terms_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      suppression: {
        Row: {
          author_hash: string
          created_at: string
          id: string
          reason: string
          source: string
        }
        Insert: {
          author_hash: string
          created_at?: string
          id?: string
          reason: string
          source: string
        }
        Update: {
          author_hash?: string
          created_at?: string
          id?: string
          reason?: string
          source?: string
        }
        Relationships: []
      }
      term_stats: {
        Row: {
          day: string
          fetched: number
          relevant: number
          source: string
          term_id: string
        }
        Insert: {
          day: string
          fetched?: number
          relevant?: number
          source: string
          term_id: string
        }
        Update: {
          day?: string
          fetched?: number
          relevant?: number
          source?: string
          term_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "term_stats_term_id_fkey"
            columns: ["term_id"]
            isOneToOne: false
            referencedRelation: "search_terms"
            referencedColumns: ["id"]
          },
        ]
      }
      themes: {
        Row: {
          count: number
          created_at: string
          example_post_ids: string[]
          id: string
          product_id: string
          summary: string
          title: string
          trend: string
          week: string
        }
        Insert: {
          count: number
          created_at?: string
          example_post_ids?: string[]
          id?: string
          product_id: string
          summary: string
          title: string
          trend?: string
          week: string
        }
        Update: {
          count?: number
          created_at?: string
          example_post_ids?: string[]
          id?: string
          product_id?: string
          summary?: string
          title?: string
          trend?: string
          week?: string
        }
        Relationships: [
          {
            foreignKeyName: "themes_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      usage_ledger: {
        Row: {
          cost_usd: number
          id: string
          product_id: string
          reads: number
          source: string
          usage_date: string
        }
        Insert: {
          cost_usd?: number
          id?: string
          product_id: string
          reads?: number
          source: string
          usage_date?: string
        }
        Update: {
          cost_usd?: number
          id?: string
          product_id?: string
          reads?: number
          source?: string
          usage_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "usage_ledger_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      feed_items: {
        Row: {
          category: string
          community: string | null
          competitor_id: string | null
          created_at: string
          excerpt: string
          highlight_end: number | null
          highlight_start: number | null
          id: string
          posted_at: string
          product_id: string
          reason: string
          relevance: number
          rival_intent: string | null
          rival_intent_score: number | null
          rival_issue: string | null
          rival_sentiment: string | null
          rival_summary: string | null
          source: string
          state: string
          switching: boolean
          tool_mentioned: string | null
          url: string
        }
        Relationships: [
          {
            foreignKeyName: "product_posts_competitor_id_fkey"
            columns: ["competitor_id"]
            isOneToOne: false
            referencedRelation: "competitors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_posts_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      apply_billing_patch: {
        Args: { p_event_at: string; p_patch: Json; p_user_id: string }
        Returns: boolean
      }
      apply_onboarding_edits: {
        Args: {
          p_competitors: Json
          p_product_id: string
          p_profile: Json
          p_terms: string[]
        }
        Returns: undefined
      }
      apply_product_edits: {
        Args: { p_product_id: string; p_profile: Json; p_terms: Json }
        Returns: undefined
      }
      claim_billing_event: {
        Args: { p_event_id: string; p_type: string }
        Returns: string
      }
      claim_jobs: {
        Args: { p_lease_seconds: number; p_limit: number; p_now: string }
        Returns: {
          attempts: number
          created_at: string
          dedupe_key: string | null
          finished_at: string | null
          id: string
          kind: string
          last_error: string | null
          locked_until: string | null
          payload: Json
          product_id: string | null
          run_after: string
          source: string | null
          status: string
          updated_at: string
        }[]
        SetofOptions: {
          from: "*"
          to: "jobs"
          isOneToOne: false
          isSetofReturn: true
        }
      }
      close_removal_request: {
        Args: {
          p_actor: string
          p_now: string
          p_request_id: string
          p_status: string
        }
        Returns: undefined
      }
      collect_terms: {
        Args: { p_limit: number; p_product_id: string; p_source: string }
        Returns: {
          id: string
          term: string
        }[]
      }
      collectable_products: {
        Args: never
        Returns: {
          id: string
          owner_id: string
        }[]
      }
      consume_budget: {
        Args: {
          p_day: string
          p_limit: number
          p_product_id: string
          p_source: string
          p_units: number
        }
        Returns: boolean
      }
      delete_posts_at_source: {
        Args: { p_external_ids: string[]; p_source: string }
        Returns: number
      }
      finish_job: {
        Args: {
          p_error_class?: string
          p_id: string
          p_payload?: Json
          p_run_after?: string
          p_status: string
        }
        Returns: undefined
      }
      first_linked_product: { Args: { p_post_id: string }; Returns: string | null }
      ingest_post: {
        Args: {
          p_author_hash: string
          p_community: string | null
          p_excerpt: string
          p_external_id: string
          p_now: string
          p_posted_at: string
          p_source: string
          p_url: string
        }
        Returns: string
      }
      llm_begin_call: {
        Args: {
          p_global_daily_usd: number
          p_lease_seconds: number
          p_now: string
          p_product_id: string | null
          p_product_monthly_usd: number
          p_reserve_usd: number
          p_task: string
          p_task_daily_calls: number | null
        }
        Returns: {
          reservation_id: string
          status: string
        }[]
      }
      llm_finish_call: {
        Args: {
          p_cache_read_tokens: number
          p_cache_write_tokens: number
          p_cost_usd: number
          p_input_tokens: number
          p_model: string
          p_now: string
          p_output_tokens: number
          p_product_id: string | null
          p_reservation_id: string
          p_task: string
        }
        Returns: undefined
      }
      llm_usage_since: {
        Args: { p_product_id: string | null; p_since: string; p_task?: string | null }
        Returns: {
          calls: number
          cost_usd: number
        }[]
      }
      purge_expired: { Args: { p_now: string }; Returns: Json }
      insert_reply_draft: {
        Args: {
          p_cap: number
          p_draft_text: string
          p_now: string
          p_product_post_id: string
        }
        Returns: string
      }
      ai_audit_queue_ready: {
        Args: { p_limit: number; p_now: string }
        Returns: {
          audit_id: string
          brand: string
          domain: string
          owner_id: string
          queue_id: string
          questions: Json
          trigger: string
        }[]
      }
      ai_audit_queue_tidy: { Args: { p_now: string }; Returns: number }
      ai_audit_recheck_candidates: {
        Args: Record<PropertyKey, never>
        Returns: {
          audit_id: string
          failed_streak: number
          last_attempt_at: string | null
          last_run_at: string | null
          open_item: boolean
          owner_id: string
        }[]
      }
      ai_audit_runs_purge: { Args: { p_now: string }; Returns: number }
      enqueue_ai_audit_recheck: {
        Args: { p_day: string; p_owner: string; p_trigger: string }
        Returns: string
      }
      record_claim_run: { Args: { p_audit_id: string }; Returns: undefined }
      claim_ai_audit: {
        Args: { p_now: string; p_token: string; p_user_id: string }
        Returns: string
      }
      create_ai_audit: {
        Args: {
          p_domain: string
          p_email: string | null
          p_global_limit: number
          p_ip_hash: string
          p_ip_limit: number
          p_email_limit: number
          p_now: string
          p_url: string
        }
        Returns: { status: string; token: string | null }[]
      }
      claim_ai_audit_customers_poll: {
        Args: { p_every_seconds: number; p_now: string; p_token: string }
        Returns: boolean
      }
      claim_ai_audit_customers_rating: {
        Args: { p_lease_seconds: number; p_now: string; p_token: string }
        Returns: boolean
      }
      reserve_ai_audit_customers: {
        Args: { p_daily_limit: number; p_now: string; p_token: string }
        Returns: string
      }
      set_ai_audit_customers_handle: {
        Args: { p_handle: string; p_token: string }
        Returns: boolean
      }
      finish_ai_audit_customers: {
        Args: { p_now: string; p_rows: Json; p_token: string }
        Returns: boolean
      }
      fail_ai_audit_customers: { Args: { p_token: string }; Returns: boolean }
      purge_ai_audits: { Args: { p_now: string }; Returns: Json }
      link_click_totals: {
        Args: { p_now: string; p_product_id: string }
        Returns: { link_id: string; recent: number; total: number }[]
      }
      record_link_click: {
        Args: { p_code: string; p_count?: boolean; p_now: string }
        Returns: { code: string; destination: string; platform: string | null }[]
      }
      record_rival_feedback: {
        Args: { p_correct: string; p_owner: string; p_product_post_id: string }
        Returns: boolean
      }
      record_public_event: {
        Args: {
          p_daily_cap: number
          p_name: string
          p_now: string
          p_props: Json
        }
        Returns: boolean
      }
      record_term_stats: {
        Args: {
          p_day: string
          p_job_id: string
          p_source: string
          p_stats: Json
        }
        Returns: boolean
      }
      reddit_recheck_posts: {
        Args: {
          p_from: string
          p_limit: number
          p_product_id: string
          p_to: string
        }
        Returns: {
          external_id: string
          url: string
        }[]
      }
      reddit_recheck_products: {
        Args: { p_from: string; p_to: string }
        Returns: {
          id: string
        }[]
      }
      remove_and_suppress: {
        Args: {
          p_actor: string
          p_author_hash: string
          p_external_id?: string | null
          p_now: string
          p_request_id: string
          p_source: string
        }
        Returns: number
      }
      reserve_job_budget: {
        Args: {
          p_day: string
          p_job_id: string
          p_limit: number
          p_monthly_cap?: number
          p_product_id: string
          p_source: string
          p_units: number
        }
        Returns: string
      }
      save_product_draft: {
        Args: {
          p_competitors: Json
          p_owner_id: string
          p_product_id: string
          p_profile: Json
          p_terms: Json
        }
        Returns: undefined
      }
      set_ai_audit_email: {
        Args: {
          p_email: string
          p_email_limit: number
          p_now: string
          p_token: string
        }
        Returns: string
      }
      settle_budget: {
        Args: {
          p_actual: number
          p_cost_usd: number
          p_day: string
          p_product_id: string
          p_reserved: number
          p_source: string
        }
        Returns: undefined
      }
      settle_job_budget: {
        Args: { p_actual: number; p_cost_usd: number; p_job_id: string }
        Returns: boolean
      }
      start_product_draft: {
        Args: { p_name: string; p_owner_id: string; p_url: string | null }
        Returns: string
      }
      submit_removal_request: {
        Args: {
          p_contact_email: string
          p_daily_limit: number
          p_details: string
          p_ip_hash: string
          p_link_or_handle: string
          p_now: string
          p_source: string
        }
        Returns: string
      }
      vendor_usage: {
        Args: { p_month_start: string; p_source: string }
        Returns: number
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const
