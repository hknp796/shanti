
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "public": {
          Tables: {
            "activity_days": {
                  Row: {
                    "day": string,"japa": number,"user_id": string,"verses_read": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"japa"?: number,"user_id": string,"verses_read"?: number
                  }
                  Update: {
                    "day"?: string,"japa"?: number,"user_id"?: string,"verses_read"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "activity_days_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"categories": {
                  Row: {
                    "feed_label": string,"id": string,"label": string,"mark": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "feed_label"?: string,"id": string,"label": string,"mark": string,"sort_order"?: number
                  }
                  Update: {
                    "feed_label"?: string,"id"?: string,"label"?: string,"mark"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"deities": {
                  Row: {
                    "id": string,"label": string,"mantra": string,"mantra_translit": string,"sanskrit": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "id": string,"label": string,"mantra": string,"mantra_translit": string,"sanskrit": string,"sort_order"?: number
                  }
                  Update: {
                    "id"?: string,"label"?: string,"mantra"?: string,"mantra_translit"?: string,"sanskrit"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"entitlements": {
                  Row: {
                    "plan": string,"plus_until": string | null,"razorpay_subscription_id": string | null,"subscription_status": string | null,"trial_used_at": string | null,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "plan"?: string,"plus_until"?: string | null,"razorpay_subscription_id"?: string | null,"subscription_status"?: string | null,"trial_used_at"?: string | null,"user_id": string
                  }
                  Update: {
                    "plan"?: string,"plus_until"?: string | null,"razorpay_subscription_id"?: string | null,"subscription_status"?: string | null,"trial_used_at"?: string | null,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "entitlements_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"goals": {
                  Row: {
                    "description": string,"label": string,"per_day": number,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "description": string,"label": string,"per_day": number,"sort_order"?: number
                  }
                  Update: {
                    "description"?: string,"label"?: string,"per_day"?: number,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"journey_progress": {
                  Row: {
                    "days_done": number,"journey_id": string,"updated_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "days_done"?: number,"journey_id": string,"updated_at"?: string,"user_id": string
                  }
                  Update: {
                    "days_done"?: number,"journey_id"?: string,"updated_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "journey_progress_journey_id_fkey"
      columns: ["journey_id"]
isOneToOne: false
      referencedRelation: "journeys"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "journey_progress_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"journeys": {
                  Row: {
                    "color": string,"days": (string)[],"description": string,"icon": string,"id": string,"is_plus": boolean,"sort_order": number,"title": string
                  }
                  ComputedFields: never
                  Insert: {
                    "color": string,"days"?: (string)[],"description": string,"icon": string,"id": string,"is_plus"?: boolean,"sort_order"?: number,"title": string
                  }
                  Update: {
                    "color"?: string,"days"?: (string)[],"description"?: string,"icon"?: string,"id"?: string,"is_plus"?: boolean,"sort_order"?: number,"title"?: string
                  }
                  Relationships: [
                    
                  ]
                },"moods": {
                  Row: {
                    "color": string,"id": string,"label": string,"sanskrit": string,"sort_order": number
                  }
                  ComputedFields: never
                  Insert: {
                    "color": string,"id": string,"label": string,"sanskrit": string,"sort_order"?: number
                  }
                  Update: {
                    "color"?: string,"id"?: string,"label"?: string,"sanskrit"?: string,"sort_order"?: number
                  }
                  Relationships: [
                    
                  ]
                },"profiles": {
                  Row: {
                    "created_at": string,"daily_limit": number,"deity": string,"feed_filter": string,"goal": number,"id": string,"japa_count": number,"mood": string,"name": string,"onboarded": boolean,"sandhya_ask": boolean,"sanskrit_size": number,"show_translit": boolean,"timezone": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"daily_limit"?: number,"deity"?: string,"feed_filter"?: string,"goal"?: number,"id": string,"japa_count"?: number,"mood"?: string,"name"?: string,"onboarded"?: boolean,"sandhya_ask"?: boolean,"sanskrit_size"?: number,"show_translit"?: boolean,"timezone"?: string
                  }
                  Update: {
                    "created_at"?: string,"daily_limit"?: number,"deity"?: string,"feed_filter"?: string,"goal"?: number,"id"?: string,"japa_count"?: number,"mood"?: string,"name"?: string,"onboarded"?: boolean,"sandhya_ask"?: boolean,"sanskrit_size"?: number,"show_translit"?: boolean,"timezone"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_deity_fkey"
      columns: ["deity"]
isOneToOne: false
      referencedRelation: "deities"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profiles_mood_fkey"
      columns: ["mood"]
isOneToOne: false
      referencedRelation: "moods"
      referencedColumns: ["id"]
    }
                  ]
                },"reflections": {
                  Row: {
                    "created_at": string,"id": string,"text": string,"user_id": string,"verse_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"text": string,"user_id"?: string,"verse_id"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"text"?: string,"user_id"?: string,"verse_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "reflections_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reflections_verse_id_fkey"
      columns: ["verse_id"]
isOneToOne: false
      referencedRelation: "verses"
      referencedColumns: ["id"]
    }
                  ]
                },"sandhya": {
                  Row: {
                    "created_at": string,"day": string,"slot": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"day": string,"slot": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"day"?: string,"slot"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sandhya_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"saved_verses": {
                  Row: {
                    "created_at": string,"user_id": string,"verse_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id"?: string,"verse_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string,"verse_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_verses_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_verses_verse_id_fkey"
      columns: ["verse_id"]
isOneToOne: false
      referencedRelation: "verses"
      referencedColumns: ["id"]
    }
                  ]
                },"verse_views": {
                  Row: {
                    "created_at": string,"user_id": string,"verse_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"user_id": string,"verse_id": string
                  }
                  Update: {
                    "created_at"?: string,"user_id"?: string,"verse_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "verse_views_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "verse_views_verse_id_fkey"
      columns: ["verse_id"]
isOneToOne: false
      referencedRelation: "verses"
      referencedColumns: ["id"]
    }
                  ]
                },"verses": {
                  Row: {
                    "category": string,"english": string,"id": string,"is_name": boolean,"moods": (string)[],"note": string,"sanskrit": string,"sort_order": number,"source": string,"translit": string,"words": Json | null
                  }
                  ComputedFields: never
                  Insert: {
                    "category": string,"english": string,"id": string,"is_name"?: boolean,"moods"?: (string)[],"note"?: string,"sanskrit": string,"sort_order"?: number,"source": string,"translit": string,"words"?: Json | null
                  }
                  Update: {
                    "category"?: string,"english"?: string,"id"?: string,"is_name"?: boolean,"moods"?: (string)[],"note"?: string,"sanskrit"?: string,"sort_order"?: number,"source"?: string,"translit"?: string,"words"?: Json | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "verses_category_fkey"
      columns: ["category"]
isOneToOne: false
      referencedRelation: "categories"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "add_japa":
{ Args: { "repetitions": number }; Returns: Json
                           },
"advance_journey":
{ Args: { "journey": string }; Returns: Json
                           },
"apply_razorpay_event":
{ Args: { "body": Json,"event_id": string }; Returns: string
                           },
"cancel_plus":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"delete_account":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"get_feed":
{ Args: { "filter_id"?: string,"page_cursor"?: string,"page_size"?: number }; Returns: Json
                           },
"get_journeys":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_me":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_meta":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_saved":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_summary":
{ Args: Record<PropertyKey, never>; Returns: Json
                           },
"get_verse":
{ Args: { "verse": string }; Returns: Json
                           },
"link_subscription":
{ Args: { "subscription_id": string,"uid": string }; Returns: undefined
                           },
"record_view":
{ Args: { "verse": string }; Returns: Json
                           },
"search_verses":
{ Args: { "query"?: string }; Returns: Json
                           },
"set_sandhya":
{ Args: { "done": boolean,"slot_id": string }; Returns: Json
                           },
"start_trial":
{ Args: Record<PropertyKey, never>; Returns: Json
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

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "public": {
          Enums: {
            
          }
        }
} as const
