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
    PostgrestVersion: "14.5"
  }
  graphql_public: {
    Tables: {
      [_ in never]: never
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      graphql: {
        Args: {
          extensions?: Json
          operationName?: string
          query?: string
          variables?: Json
        }
        Returns: Json
      }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
  public: {
    Tables: {
      article_resources: {
        Row: {
          article_id: string
          created_at: string
          relation_type: string
          resource_id: string
          sort_order: number
          start_seconds: number | null
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          relation_type?: string
          resource_id: string
          sort_order?: number
          start_seconds?: number | null
        }
        Update: {
          article_id?: string
          created_at?: string
          relation_type?: string
          resource_id?: string
          sort_order?: number
          start_seconds?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "article_resources_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "article_resources_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
        ]
      }
      assets: {
        Row: {
          alt_text_en: string | null
          alt_text_zh: string | null
          created_at: string
          created_by: string | null
          file_name: string
          file_size_bytes: number
          file_url: string
          height: number | null
          id: string
          is_system: boolean
          mime_type: string
          s3_key: string
          width: number | null
        }
        ComputedFields: never
        Insert: {
          alt_text_en?: string | null
          alt_text_zh?: string | null
          created_at?: string
          created_by?: string | null
          file_name: string
          file_size_bytes: number
          file_url: string
          height?: number | null
          id?: string
          is_system?: boolean
          mime_type: string
          s3_key: string
          width?: number | null
        }
        Update: {
          alt_text_en?: string | null
          alt_text_zh?: string | null
          created_at?: string
          created_by?: string | null
          file_name?: string
          file_size_bytes?: number
          file_url?: string
          height?: number | null
          id?: string
          is_system?: boolean
          mime_type?: string
          s3_key?: string
          width?: number | null
        }
        Relationships: []
      }
      audit_logs: {
        Row: {
          actor_email: string
          actor_id: string | null
          actor_name: string
          created_at: string
          id: string
          new_values: Json | null
          old_values: Json | null
          operation: string
          record_id: string
          record_label: string | null
          table_name: string
        }
        ComputedFields: never
        Insert: {
          actor_email?: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          operation: string
          record_id: string
          record_label?: string | null
          table_name: string
        }
        Update: {
          actor_email?: string
          actor_id?: string | null
          actor_name?: string
          created_at?: string
          id?: string
          new_values?: Json | null
          old_values?: Json | null
          operation?: string
          record_id?: string
          record_label?: string | null
          table_name?: string
        }
        Relationships: []
      }
      collection_items: {
        Row: {
          article_id: string | null
          collection_id: string
          created_at: string
          id: string
          resource_id: string | null
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          article_id?: string | null
          collection_id: string
          created_at?: string
          id?: string
          resource_id?: string | null
          sort_order?: number
        }
        Update: {
          article_id?: string | null
          collection_id?: string
          created_at?: string
          id?: string
          resource_id?: string | null
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "collection_items_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_collection_id_fkey"
            columns: ["collection_id"]
            isOneToOne: false
            referencedRelation: "collections"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collection_items_resource_id_fkey"
            columns: ["resource_id"]
            isOneToOne: false
            referencedRelation: "resources"
            referencedColumns: ["id"]
          },
        ]
      }
      collections: {
        Row: {
          collection_type: string
          cover_asset_id: string | null
          created_at: string
          description_en: string | null
          description_zh: string | null
          event_id: string | null
          external_source_key: string | null
          id: string
          is_featured: boolean
          short_id: string
          slug: string | null
          status: string
          title_en: string | null
          title_zh: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          collection_type: string
          cover_asset_id?: string | null
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          event_id?: string | null
          external_source_key?: string | null
          id?: string
          is_featured?: boolean
          short_id?: string
          slug?: string | null
          status?: string
          title_en?: string | null
          title_zh: string
          updated_at?: string
        }
        Update: {
          collection_type?: string
          cover_asset_id?: string | null
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          event_id?: string | null
          external_source_key?: string | null
          id?: string
          is_featured?: boolean
          short_id?: string
          slug?: string | null
          status?: string
          title_en?: string | null
          title_zh?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "collections_cover_asset_id_fkey"
            columns: ["cover_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "collections_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      content_pages: {
        Row: {
          body_en: string | null
          body_zh: string
          cover_asset_id: string | null
          cover_original_asset_id: string | null
          created_at: string
          external_source_key: string | null
          id: string
          is_pinned_in_feed: boolean
          is_standalone: boolean
          published_at: string | null
          short_id: string
          slug: string | null
          status: string
          summary_en: string | null
          summary_zh: string | null
          title_en: string | null
          title_zh: string
          type: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          body_en?: string | null
          body_zh?: string
          cover_asset_id?: string | null
          cover_original_asset_id?: string | null
          created_at?: string
          external_source_key?: string | null
          id?: string
          is_pinned_in_feed?: boolean
          is_standalone?: boolean
          published_at?: string | null
          short_id?: string
          slug?: string | null
          status?: string
          summary_en?: string | null
          summary_zh?: string | null
          title_en?: string | null
          title_zh: string
          type?: string
          updated_at?: string
        }
        Update: {
          body_en?: string | null
          body_zh?: string
          cover_asset_id?: string | null
          cover_original_asset_id?: string | null
          created_at?: string
          external_source_key?: string | null
          id?: string
          is_pinned_in_feed?: boolean
          is_standalone?: boolean
          published_at?: string | null
          short_id?: string
          slug?: string | null
          status?: string
          summary_en?: string | null
          summary_zh?: string | null
          title_en?: string | null
          title_zh?: string
          type?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "content_pages_cover_asset_id_fkey"
            columns: ["cover_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "content_pages_cover_original_asset_id_fkey"
            columns: ["cover_original_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
        ]
      }
      event_articles: {
        Row: {
          article_id: string
          created_at: string
          event_id: string
          sort_order: number
        }
        ComputedFields: never
        Insert: {
          article_id: string
          created_at?: string
          event_id: string
          sort_order?: number
        }
        Update: {
          article_id?: string
          created_at?: string
          event_id?: string
          sort_order?: number
        }
        Relationships: [
          {
            foreignKeyName: "event_articles_article_id_fkey"
            columns: ["article_id"]
            isOneToOne: false
            referencedRelation: "content_pages"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "event_articles_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      events: {
        Row: {
          banner_asset_id: string | null
          banner_original_asset_id: string | null
          blackout_dates: string[] | null
          body_en: string | null
          body_zh: string
          code: string | null
          created_at: string
          cta_label_en: string | null
          cta_label_zh: string | null
          end_date: string
          external_url: string | null
          id: string
          is_all_day: boolean
          is_featured: boolean
          is_in_person: boolean | null
          is_livestream: boolean | null
          is_livestream_live: boolean
          is_standalone: boolean
          languages: string[] | null
          linked_form_id: string | null
          livestream_config: Json | null
          organizer_id: string | null
          recurrence_rule: Json | null
          registration_mode: string | null
          registration_status: string
          short_id: string
          slug: string | null
          start_date: string
          status: string
          summary_en: string | null
          summary_zh: string | null
          timezone: string
          title_en: string | null
          title_zh: string
          updated_at: string
          venue_id: string | null
          venue_override_en: string | null
          venue_override_zh: string | null
        }
        ComputedFields: never
        Insert: {
          banner_asset_id?: string | null
          banner_original_asset_id?: string | null
          blackout_dates?: string[] | null
          body_en?: string | null
          body_zh?: string
          code?: string | null
          created_at?: string
          cta_label_en?: string | null
          cta_label_zh?: string | null
          end_date: string
          external_url?: string | null
          id?: string
          is_all_day?: boolean
          is_featured?: boolean
          is_in_person?: boolean | null
          is_livestream?: boolean | null
          is_livestream_live?: boolean
          is_standalone?: boolean
          languages?: string[] | null
          linked_form_id?: string | null
          livestream_config?: Json | null
          organizer_id?: string | null
          recurrence_rule?: Json | null
          registration_mode?: string | null
          registration_status?: string
          short_id?: string
          slug?: string | null
          start_date: string
          status?: string
          summary_en?: string | null
          summary_zh?: string | null
          timezone?: string
          title_en?: string | null
          title_zh: string
          updated_at?: string
          venue_id?: string | null
          venue_override_en?: string | null
          venue_override_zh?: string | null
        }
        Update: {
          banner_asset_id?: string | null
          banner_original_asset_id?: string | null
          blackout_dates?: string[] | null
          body_en?: string | null
          body_zh?: string
          code?: string | null
          created_at?: string
          cta_label_en?: string | null
          cta_label_zh?: string | null
          end_date?: string
          external_url?: string | null
          id?: string
          is_all_day?: boolean
          is_featured?: boolean
          is_in_person?: boolean | null
          is_livestream?: boolean | null
          is_livestream_live?: boolean
          is_standalone?: boolean
          languages?: string[] | null
          linked_form_id?: string | null
          livestream_config?: Json | null
          organizer_id?: string | null
          recurrence_rule?: Json | null
          registration_mode?: string | null
          registration_status?: string
          short_id?: string
          slug?: string | null
          start_date?: string
          status?: string
          summary_en?: string | null
          summary_zh?: string | null
          timezone?: string
          title_en?: string | null
          title_zh?: string
          updated_at?: string
          venue_id?: string | null
          venue_override_en?: string | null
          venue_override_zh?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "events_banner_asset_id_fkey"
            columns: ["banner_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_banner_original_asset_id_fkey"
            columns: ["banner_original_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_linked_form_id_fkey"
            columns: ["linked_form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_organizer_id_fkey"
            columns: ["organizer_id"]
            isOneToOne: false
            referencedRelation: "organizers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "events_venue_id_fkey"
            columns: ["venue_id"]
            isOneToOne: false
            referencedRelation: "venues"
            referencedColumns: ["id"]
          },
        ]
      }
      forms: {
        Row: {
          created_at: string
          event_id: string | null
          id: string
          is_followup: boolean
          lodge_config: NonNullable<Json>
          module_scope: string
          schema: NonNullable<Json>
          slug: string | null
          status: string
          status_config: NonNullable<Json>
          title: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          event_id?: string | null
          id?: string
          is_followup?: boolean
          lodge_config?: NonNullable<Json>
          module_scope?: string
          schema?: NonNullable<Json>
          slug?: string | null
          status?: string
          status_config?: NonNullable<Json>
          title: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string
          event_id?: string | null
          id?: string
          is_followup?: boolean
          lodge_config?: NonNullable<Json>
          module_scope?: string
          schema?: NonNullable<Json>
          slug?: string | null
          status?: string
          status_config?: NonNullable<Json>
          title?: string
          updated_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "forms_event_id_fkey"
            columns: ["event_id"]
            isOneToOne: false
            referencedRelation: "events"
            referencedColumns: ["id"]
          },
        ]
      }
      organizers: {
        Row: {
          created_at: string
          description_en: string | null
          description_zh: string | null
          id: string
          name_en: string
          name_zh: string | null
          url: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          id?: string
          name_en: string
          name_zh?: string | null
          url?: string | null
        }
        Update: {
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          id?: string
          name_en?: string
          name_zh?: string | null
          url?: string | null
        }
        Relationships: []
      }
      resources: {
        Row: {
          author_speaker_en: string | null
          author_speaker_zh: string | null
          cover_asset_id: string | null
          created_at: string
          description_en: string | null
          description_zh: string | null
          duration_seconds: number | null
          external_source_key: string | null
          external_url: string | null
          id: string
          is_featured: boolean
          media_meta: NonNullable<Json>
          recorded_at: string | null
          short_id: string
          slug: string | null
          source_type: string
          status: string
          target_asset_id: string | null
          target_page_id: string | null
          title_en: string | null
          title_zh: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          author_speaker_en?: string | null
          author_speaker_zh?: string | null
          cover_asset_id?: string | null
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          duration_seconds?: number | null
          external_source_key?: string | null
          external_url?: string | null
          id?: string
          is_featured?: boolean
          media_meta?: NonNullable<Json>
          recorded_at?: string | null
          short_id?: string
          slug?: string | null
          source_type: string
          status?: string
          target_asset_id?: string | null
          target_page_id?: string | null
          title_en?: string | null
          title_zh: string
          updated_at?: string
        }
        Update: {
          author_speaker_en?: string | null
          author_speaker_zh?: string | null
          cover_asset_id?: string | null
          created_at?: string
          description_en?: string | null
          description_zh?: string | null
          duration_seconds?: number | null
          external_source_key?: string | null
          external_url?: string | null
          id?: string
          is_featured?: boolean
          media_meta?: NonNullable<Json>
          recorded_at?: string | null
          short_id?: string
          slug?: string | null
          source_type?: string
          status?: string
          target_asset_id?: string | null
          target_page_id?: string | null
          title_en?: string | null
          title_zh?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "resources_cover_asset_id_fkey"
            columns: ["cover_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_target_asset_id_fkey"
            columns: ["target_asset_id"]
            isOneToOne: false
            referencedRelation: "assets"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "resources_target_page_id_fkey"
            columns: ["target_page_id"]
            isOneToOne: false
            referencedRelation: "content_pages"
            referencedColumns: ["id"]
          },
        ]
      }
      submissions: {
        Row: {
          applicant_name: string | null
          applicant_phone_suffix: string | null
          applicant_seq_num: number | null
          applicant_token: string
          created_at: string
          event_code: string
          event_id: string
          form_id: string
          id: string
          is_archived: boolean
          is_processed: boolean | null
          is_test: boolean | null
          locale: string | null
          response: NonNullable<Json>
          status_data: NonNullable<Json>
        }
        ComputedFields: never
        Insert: {
          applicant_name?: string | null
          applicant_phone_suffix?: string | null
          applicant_seq_num?: number | null
          applicant_token: string
          created_at?: string
          event_code: string
          event_id: string
          form_id: string
          id?: string
          is_archived?: boolean
          is_processed?: boolean | null
          is_test?: boolean | null
          locale?: string | null
          response?: NonNullable<Json>
          status_data?: NonNullable<Json>
        }
        Update: {
          applicant_name?: string | null
          applicant_phone_suffix?: string | null
          applicant_seq_num?: number | null
          applicant_token?: string
          created_at?: string
          event_code?: string
          event_id?: string
          form_id?: string
          id?: string
          is_archived?: boolean
          is_processed?: boolean | null
          is_test?: boolean | null
          locale?: string | null
          response?: NonNullable<Json>
          status_data?: NonNullable<Json>
        }
        Relationships: [
          {
            foreignKeyName: "submissions_form_id_fkey"
            columns: ["form_id"]
            isOneToOne: false
            referencedRelation: "forms"
            referencedColumns: ["id"]
          },
        ]
      }
      taggables: {
        Row: {
          created_at: string
          tag_id: string
          taggable_id: string
          taggable_type: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          tag_id: string
          taggable_id: string
          taggable_type: string
        }
        Update: {
          created_at?: string
          tag_id?: string
          taggable_id?: string
          taggable_type?: string
        }
        Relationships: [
          {
            foreignKeyName: "taggables_tag_id_fkey"
            columns: ["tag_id"]
            isOneToOne: false
            referencedRelation: "tags"
            referencedColumns: ["id"]
          },
        ]
      }
      tags: {
        Row: {
          color: string
          created_at: string
          id: string
          is_pillar: boolean
          name_en: string | null
          name_zh: string
          short_id: string
          slug: string | null
        }
        ComputedFields: never
        Insert: {
          color?: string
          created_at?: string
          id?: string
          is_pillar?: boolean
          name_en?: string | null
          name_zh: string
          short_id?: string
          slug?: string | null
        }
        Update: {
          color?: string
          created_at?: string
          id?: string
          is_pillar?: boolean
          name_en?: string | null
          name_zh?: string
          short_id?: string
          slug?: string | null
        }
        Relationships: []
      }
      team_members: {
        Row: {
          created_at: string | null
          display_name: string
          email: string
          id: string
          roles: string[] | null
          status: string
          updated_at: string | null
        }
        ComputedFields: never
        Insert: {
          created_at?: string | null
          display_name: string
          email: string
          id: string
          roles?: string[] | null
          status?: string
          updated_at?: string | null
        }
        Update: {
          created_at?: string | null
          display_name?: string
          email?: string
          id?: string
          roles?: string[] | null
          status?: string
          updated_at?: string | null
        }
        Relationships: []
      }
      venues: {
        Row: {
          address_en: string | null
          address_zh: string | null
          amap_url: string | null
          created_at: string
          google_maps_url: string | null
          id: string
          name_en: string | null
          name_zh: string
          timezone: string
          transport_guide_en: string | null
          transport_guide_zh: string | null
        }
        ComputedFields: never
        Insert: {
          address_en?: string | null
          address_zh?: string | null
          amap_url?: string | null
          created_at?: string
          google_maps_url?: string | null
          id?: string
          name_en?: string | null
          name_zh: string
          timezone?: string
          transport_guide_en?: string | null
          transport_guide_zh?: string | null
        }
        Update: {
          address_en?: string | null
          address_zh?: string | null
          amap_url?: string | null
          created_at?: string
          google_maps_url?: string | null
          id?: string
          name_en?: string | null
          name_zh?: string
          timezone?: string
          transport_guide_en?: string | null
          transport_guide_zh?: string | null
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      nanoid: { Args: { alphabet?: string; size?: number }; Returns: string }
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
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {},
  },
} as const
