
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {

  "app_private": {
          Tables: {
            "billed_provider_costs": {
                  Row: {
                    "billed_usd": number,"connector_id": string,"day": string,"fetched_at": string,"source": string
                  }
                  ComputedFields: never
                  Insert: {
                    "billed_usd": number,"connector_id": string,"day": string,"fetched_at"?: string,"source": string
                  }
                  Update: {
                    "billed_usd"?: number,"connector_id"?: string,"day"?: string,"fetched_at"?: string,"source"?: string
                  }
                  Relationships: [

                  ]
                },"memberships": {
                  Row: {
                    "active": boolean,"clerk_user_id": string,"organization_id": string,"role": string
                  }
                  ComputedFields: never
                  Insert: {
                    "active"?: boolean,"clerk_user_id": string,"organization_id": string,"role": string
                  }
                  Update: {
                    "active"?: boolean,"clerk_user_id"?: string,"organization_id"?: string,"role"?: string
                  }
                  Relationships: [

                  ]
                },"operational_alerts": {
                  Row: {
                    "connector_id": string | null,"detail": NonNullable<Json>,"first_seen_at": string,"id": string,"kind": string,"last_seen_at": string,"occurrences": number,"organization_id": string | null,"resolved_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "connector_id"?: string | null,"detail"?: NonNullable<Json>,"first_seen_at"?: string,"id"?: string,"kind": string,"last_seen_at"?: string,"occurrences"?: number,"organization_id"?: string | null,"resolved_at"?: string | null
                  }
                  Update: {
                    "connector_id"?: string | null,"detail"?: NonNullable<Json>,"first_seen_at"?: string,"id"?: string,"kind"?: string,"last_seen_at"?: string,"occurrences"?: number,"organization_id"?: string | null,"resolved_at"?: string | null
                  }
                  Relationships: [

                  ]
                },"organization_quota_overrides": {
                  Row: {
                    "daily_requests": number | null,"monthly_requests": number | null,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_requests"?: number | null,"monthly_requests"?: number | null,"organization_id": string
                  }
                  Update: {
                    "daily_requests"?: number | null,"monthly_requests"?: number | null,"organization_id"?: string
                  }
                  Relationships: [

                  ]
                },"outbox_events": {
                  Row: {
                    "attempts": number,"available_at": string,"created_at": string,"event_type": string,"id": string,"lease_expires_at": string | null,"lease_token": string | null,"max_attempts": number,"organization_id": string,"payload": NonNullable<Json>,"run_id": string,"status": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"available_at"?: string,"created_at"?: string,"event_type": string,"id"?: string,"lease_expires_at"?: string | null,"lease_token"?: string | null,"max_attempts"?: number,"organization_id": string,"payload": NonNullable<Json>,"run_id": string,"status"?: string
                  }
                  Update: {
                    "attempts"?: number,"available_at"?: string,"created_at"?: string,"event_type"?: string,"id"?: string,"lease_expires_at"?: string | null,"lease_token"?: string | null,"max_attempts"?: number,"organization_id"?: string,"payload"?: NonNullable<Json>,"run_id"?: string,"status"?: string
                  }
                  Relationships: [

                  ]
                },"provider_prices": {
                  Row: {
                    "connector_id": string,"effective_from": string,"input_usd_per_mtok": number,"model": string,"output_usd_per_mtok": number,"prompt_tokens_up_to": number | null,"search_usd_per_call": number,"source_url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "connector_id": string,"effective_from": string,"input_usd_per_mtok": number,"model": string,"output_usd_per_mtok": number,"prompt_tokens_up_to"?: number | null,"search_usd_per_call": number,"source_url": string
                  }
                  Update: {
                    "connector_id"?: string,"effective_from"?: string,"input_usd_per_mtok"?: number,"model"?: string,"output_usd_per_mtok"?: number,"prompt_tokens_up_to"?: number | null,"search_usd_per_call"?: number,"source_url"?: string
                  }
                  Relationships: [

                  ]
                },"quota_policy": {
                  Row: {
                    "daily_requests": number,"monthly_requests": number,"singleton": boolean,"warn_ratio": number
                  }
                  ComputedFields: never
                  Insert: {
                    "daily_requests"?: number,"monthly_requests"?: number,"singleton"?: boolean,"warn_ratio"?: number
                  }
                  Update: {
                    "daily_requests"?: number,"monthly_requests"?: number,"singleton"?: boolean,"warn_ratio"?: number
                  }
                  Relationships: [

                  ]
                },"report_snapshot_failures": {
                  Row: {
                    "reason": string,"recorded_at": string,"run_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "reason": string,"recorded_at"?: string,"run_id": string
                  }
                  Update: {
                    "reason"?: string,"recorded_at"?: string,"run_id"?: string
                  }
                  Relationships: [

                  ]
                },"worker_limits": {
                  Row: {
                    "global_concurrency": number,"lease_seconds": number,"max_attempts": number,"outbox_max_attempts": number,"provider_concurrency": number,"retry_base_seconds": number,"run_concurrency": number,"singleton": boolean,"tenant_concurrency": number,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "global_concurrency": number,"lease_seconds": number,"max_attempts": number,"outbox_max_attempts": number,"provider_concurrency": number,"retry_base_seconds": number,"run_concurrency": number,"singleton"?: boolean,"tenant_concurrency": number,"updated_at"?: string
                  }
                  Update: {
                    "global_concurrency"?: number,"lease_seconds"?: number,"max_attempts"?: number,"outbox_max_attempts"?: number,"provider_concurrency"?: number,"retry_base_seconds"?: number,"run_concurrency"?: number,"singleton"?: boolean,"tenant_concurrency"?: number,"updated_at"?: string
                  }
                  Relationships: [

                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "acknowledge_measurement_outbox":
{ Args: { "p_event_id": string,"p_lease_token": string }; Returns: boolean
                           },
"assert_cost_window":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"attempt_cost_usd":
{ Args: { "p_at": string,"p_connector_id": string,"p_model": string,"p_usage": Json }; Returns: number
                           },
"cancel_measurement_run":
{ Args: { "p_organization_id": string,"p_run_id": string }; Returns: boolean
                           },
"claim_measurement_outbox":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"event_id": string,"event_type": string,"lease_expires_at": string,"lease_token": string,"organization_id": string,"payload": Json,"run_id": string
            }[]
                           },
"claim_measurement_tasks":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"created_at": string,"input": Json,"lease_expires_at": string,"lease_token": string,"organization_id": string,"provider_key": string,"question_id": string,"run_id": string,"target_key": string,"task_id": string
            }[]
                           },
"create_measurement_run":
{ Args: { "p_actor_id": string,"p_idempotency_key": string,"p_organization_id": string,"p_plan": Json,"p_policy": Json,"p_study_version_id": string }; Returns: {
              "created": boolean,"run_id": string
            }[]
                           },
"estimated_provider_costs":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "attempts": number,"connector_id": string,"day": string,"estimated_usd": number,"unpriced_attempts": number,"unpriced_models": Json
            }[]
                           },
"evaluate_connector_alerts":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"evaluate_cost_alerts":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"evaluate_operational_alerts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fail_measurement_outbox":
{ Args: { "p_event_id": string,"p_lease_token": string }; Returns: boolean
                           },
"fail_measurement_task":
{ Args: { "p_error": string,"p_lease_token": string,"p_retry_after_seconds"?: number,"p_task_id": string }; Returns: boolean
                           },
"finish_measurement_task":
{ Args: { "p_lease_token": string,"p_result": Json,"p_task_id": string }; Returns: boolean
                           },
"is_active_member":
{ Args: { "p_organization_id": string }; Returns: boolean
                           },
"is_launch_city":
{ Args: { "p_city": string }; Returns: boolean
                           },
"is_study_array":
{ Args: { "p_item": string,"p_max": number,"p_min": number,"p_value": Json }; Returns: boolean
                           },
"is_study_entity":
{ Args: { "p_value": Json }; Returns: boolean
                           },
"is_study_question":
{ Args: { "p_value": Json }; Returns: boolean
                           },
"is_study_text":
{ Args: { "p_value": Json }; Returns: boolean
                           },
"is_valid_city_selection":
{ Args: { "p_cities": Json,"p_market": Json }; Returns: boolean
                           },
"is_valid_name":
{ Args: { "p_max": number,"p_value": string }; Returns: boolean
                           },
"is_valid_study_definition":
{ Args: { "p_definition": Json }; Returns: boolean
                           },
"organization_quota_state":
{ Args: { "p_organization_id": string }; Returns: {
              "daily_limit": number,"daily_used": number,"monthly_limit": number,"monthly_used": number,"warn_ratio": number
            }[]
                           },
"organization_request_usage":
{ Args: { "p_organization_id": string,"p_since": string }; Returns: number
                           },
"provider_cost_reconciliation":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "attempts": number,"billed_usd": number,"connector_id": string,"day": string,"drift_ratio": number,"estimated_usd": number,"unpriced_attempts": number,"unpriced_models": Json
            }[]
                           },
"publish_report_snapshot":
{ Args: { "p_comparability_key": string,"p_payload": Json,"p_run_id": string,"p_scoring_version": string }; Returns: string
                           },
"raise_quota_alerts":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"raise_run_stalled_alerts":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"reconcile_measurement_work":
{ Args: { "p_limit"?: number }; Returns: {
              "recovered_outbox": number,"recovered_tasks": number,"stalled_runs": number,"terminal_tasks": number
            }[]
                           },
"reconcile_provider_costs":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "attempts": number,"billed_usd": number,"connector_id": string,"day": string,"drift_ratio": number,"estimated_usd": number,"unpriced_attempts": number,"unpriced_models": Json
            }[]
                           },
"record_answer_labels":
{ Args: { "p_labels": Json,"p_labels_version": string,"p_model": string,"p_task_id": string }; Returns: boolean
                           },
"record_billed_provider_cost":
{ Args: { "p_billed_usd": number,"p_connector_id": string,"p_day": string,"p_source": string }; Returns: undefined
                           },
"record_snapshot_failure":
{ Args: { "p_reason": string,"p_run_id": string }; Returns: boolean
                           },
"settle_measurement_attempt":
{ Args: { "p_attempt": number,"p_error_code": string,"p_lease_token": string,"p_observation": Json,"p_outcome": string,"p_provenance": Json,"p_retry_after_seconds": number,"p_task_id": string,"p_usage": Json }; Returns: boolean
                           },
"snapshot_is_baseline_eligible":
{ Args: { "p_payload": Json }; Returns: boolean
                           },
"tracking_period":
{ Args: { "p_at": string,"p_cadence": string }; Returns: string
                           },
"upsert_operational_alert":
{ Args: { "p_connector_id": string,"p_detail": Json,"p_kind": string,"p_organization_id": string }; Returns: undefined
                           },
"usage_count":
{ Args: { "p_key": string,"p_usage": Json }; Returns: number
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "brands": {
                  Row: {
                    "created_at": string,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"name": string,"organization_id": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "brands_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"measurement_answer_labels": {
                  Row: {
                    "labelled_at": string,"labels": NonNullable<Json>,"labels_version": string,"model": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "labelled_at"?: string,"labels": NonNullable<Json>,"labels_version": string,"model": string,"task_id": string
                  }
                  Update: {
                    "labelled_at"?: string,"labels"?: NonNullable<Json>,"labels_version"?: string,"model"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_answer_labels_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "measurement_observations"
      referencedColumns: ["task_id"]
    }
                  ]
                },"measurement_observations": {
                  Row: {
                    "attempt": number,"observation": NonNullable<Json>,"selected_at": string,"task_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt": number,"observation": NonNullable<Json>,"selected_at"?: string,"task_id": string
                  }
                  Update: {
                    "attempt"?: number,"observation"?: NonNullable<Json>,"selected_at"?: string,"task_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_observations_task_id_attempt_fkey"
      columns: ["task_id","attempt"]
isOneToOne: false
      referencedRelation: "measurement_task_attempts"
      referencedColumns: ["task_id","attempt"]
    },{
      foreignKeyName: "measurement_observations_task_id_fkey"
      columns: ["task_id"]
isOneToOne: true
      referencedRelation: "measurement_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"measurement_runs": {
                  Row: {
                    "cancel_requested_at": string | null,"created_at": string,"dispatch_budget": number,"id": string,"idempotency_key": string,"organization_id": string,"plan": NonNullable<Json>,"request_hash": string,"requested_by": string,"stalled_at": string | null,"stalled_reason": string | null,"status": string,"study_version_id": string,"task_limit": number
                  }
                  ComputedFields: never
                  Insert: {
                    "cancel_requested_at"?: string | null,"created_at"?: string,"dispatch_budget"?: number,"id"?: string,"idempotency_key": string,"organization_id": string,"plan": NonNullable<Json>,"request_hash": string,"requested_by": string,"stalled_at"?: string | null,"stalled_reason"?: string | null,"status"?: string,"study_version_id": string,"task_limit": number
                  }
                  Update: {
                    "cancel_requested_at"?: string | null,"created_at"?: string,"dispatch_budget"?: number,"id"?: string,"idempotency_key"?: string,"organization_id"?: string,"plan"?: NonNullable<Json>,"request_hash"?: string,"requested_by"?: string,"stalled_at"?: string | null,"stalled_reason"?: string | null,"status"?: string,"study_version_id"?: string,"task_limit"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_runs_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "measurement_runs_study_version_id_organization_id_fkey"
      columns: ["study_version_id","organization_id"]
isOneToOne: false
      referencedRelation: "study_versions"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"measurement_task_attempts": {
                  Row: {
                    "attempt": number,"error_code": string | null,"lease_token": string,"outcome": string,"provenance": NonNullable<Json>,"recorded_at": string,"task_id": string,"usage": NonNullable<Json>
                  }
                  ComputedFields: never
                  Insert: {
                    "attempt": number,"error_code"?: string | null,"lease_token": string,"outcome": string,"provenance"?: NonNullable<Json>,"recorded_at"?: string,"task_id": string,"usage"?: NonNullable<Json>
                  }
                  Update: {
                    "attempt"?: number,"error_code"?: string | null,"lease_token"?: string,"outcome"?: string,"provenance"?: NonNullable<Json>,"recorded_at"?: string,"task_id"?: string,"usage"?: NonNullable<Json>
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_task_attempts_task_id_fkey"
      columns: ["task_id"]
isOneToOne: false
      referencedRelation: "measurement_tasks"
      referencedColumns: ["id"]
    }
                  ]
                },"measurement_tasks": {
                  Row: {
                    "attempts": number,"available_at": string,"city": string | null,"created_at": string,"deadline_at": string,"id": string,"input": NonNullable<Json>,"last_error": string | null,"lease_expires_at": string | null,"lease_token": string | null,"max_attempts": number,"organization_id": string,"provider_key": string,"question_id": string,"repetition": number,"run_id": string,"status": string,"target_key": string,"task_key": string
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"available_at"?: string,"city"?: string | null,"created_at"?: string,"deadline_at"?: string,"id"?: string,"input": NonNullable<Json>,"last_error"?: string | null,"lease_expires_at"?: string | null,"lease_token"?: string | null,"max_attempts"?: number,"organization_id": string,"provider_key"?: string,"question_id": string,"repetition": number,"run_id": string,"status"?: string,"target_key": string,"task_key": string
                  }
                  Update: {
                    "attempts"?: number,"available_at"?: string,"city"?: string | null,"created_at"?: string,"deadline_at"?: string,"id"?: string,"input"?: NonNullable<Json>,"last_error"?: string | null,"lease_expires_at"?: string | null,"lease_token"?: string | null,"max_attempts"?: number,"organization_id"?: string,"provider_key"?: string,"question_id"?: string,"repetition"?: number,"run_id"?: string,"status"?: string,"target_key"?: string,"task_key"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "measurement_tasks_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "measurement_tasks_run_id_organization_id_fkey"
      columns: ["run_id","organization_id"]
isOneToOne: false
      referencedRelation: "measurement_runs"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"organizations": {
                  Row: {
                    "clerk_organization_id": string,"created_at": string,"id": string,"name": string
                  }
                  ComputedFields: never
                  Insert: {
                    "clerk_organization_id": string,"created_at"?: string,"id"?: string,"name": string
                  }
                  Update: {
                    "clerk_organization_id"?: string,"created_at"?: string,"id"?: string,"name"?: string
                  }
                  Relationships: [

                  ]
                },"report_snapshots": {
                  Row: {
                    "comparability_key": string,"created_at": string,"id": string,"organization_id": string,"payload": NonNullable<Json>,"run_id": string,"scoring_version": string,"study_id": string,"study_version_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comparability_key": string,"created_at"?: string,"id"?: string,"organization_id": string,"payload": NonNullable<Json>,"run_id": string,"scoring_version": string,"study_id": string,"study_version_id": string
                  }
                  Update: {
                    "comparability_key"?: string,"created_at"?: string,"id"?: string,"organization_id"?: string,"payload"?: NonNullable<Json>,"run_id"?: string,"scoring_version"?: string,"study_id"?: string,"study_version_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "report_snapshots_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "report_snapshots_run_id_organization_id_fkey"
      columns: ["run_id","organization_id"]
isOneToOne: false
      referencedRelation: "measurement_runs"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "report_snapshots_study_id_organization_id_fkey"
      columns: ["study_id","organization_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "report_snapshots_study_version_id_organization_id_fkey"
      columns: ["study_version_id","organization_id"]
isOneToOne: false
      referencedRelation: "study_versions"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"studies": {
                  Row: {
                    "brand_id": string,"created_at": string,"id": string,"name": string,"organization_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "brand_id": string,"created_at"?: string,"id"?: string,"name": string,"organization_id": string
                  }
                  Update: {
                    "brand_id"?: string,"created_at"?: string,"id"?: string,"name"?: string,"organization_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "studies_brand_id_organization_id_fkey"
      columns: ["brand_id","organization_id"]
isOneToOne: false
      referencedRelation: "brands"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "studies_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    }
                  ]
                },"study_report_baselines": {
                  Row: {
                    "comparability_key": string,"organization_id": string,"snapshot_id": string,"study_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comparability_key": string,"organization_id": string,"snapshot_id": string,"study_id": string,"updated_at"?: string
                  }
                  Update: {
                    "comparability_key"?: string,"organization_id"?: string,"snapshot_id"?: string,"study_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_report_baselines_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_report_baselines_snapshot_id_organization_id_fkey"
      columns: ["snapshot_id","organization_id"]
isOneToOne: false
      referencedRelation: "report_snapshots"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "study_report_baselines_study_id_organization_id_fkey"
      columns: ["study_id","organization_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"study_report_pointers": {
                  Row: {
                    "latest_snapshot_id": string,"organization_id": string,"study_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "latest_snapshot_id": string,"organization_id": string,"study_id": string,"updated_at"?: string
                  }
                  Update: {
                    "latest_snapshot_id"?: string,"organization_id"?: string,"study_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_report_pointers_latest_snapshot_id_organization_id_fkey"
      columns: ["latest_snapshot_id","organization_id"]
isOneToOne: false
      referencedRelation: "report_snapshots"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "study_report_pointers_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_report_pointers_study_id_organization_id_fkey"
      columns: ["study_id","organization_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"study_versions": {
                  Row: {
                    "created_at": string,"definition": NonNullable<Json>,"id": string,"method_version": string,"organization_id": string,"panel_version": string,"study_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"definition": NonNullable<Json>,"id"?: string,"method_version": string,"organization_id": string,"panel_version": string,"study_id": string
                  }
                  Update: {
                    "created_at"?: string,"definition"?: NonNullable<Json>,"id"?: string,"method_version"?: string,"organization_id"?: string,"panel_version"?: string,"study_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "study_versions_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: false
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "study_versions_study_id_organization_id_fkey"
      columns: ["study_id","organization_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                },"tracking_schedules": {
                  Row: {
                    "actor_id": string,"cadence": string,"last_attempted_at": string | null,"last_error": string | null,"last_period": string | null,"last_run_id": string | null,"organization_id": string,"paused": boolean,"study_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"cadence": string,"last_attempted_at"?: string | null,"last_error"?: string | null,"last_period"?: string | null,"last_run_id"?: string | null,"organization_id": string,"paused"?: boolean,"study_id": string,"updated_at"?: string
                  }
                  Update: {
                    "actor_id"?: string,"cadence"?: string,"last_attempted_at"?: string | null,"last_error"?: string | null,"last_period"?: string | null,"last_run_id"?: string | null,"organization_id"?: string,"paused"?: boolean,"study_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "tracking_schedules_last_run_id_organization_id_fkey"
      columns: ["last_run_id","organization_id"]
isOneToOne: false
      referencedRelation: "measurement_runs"
      referencedColumns: ["id","organization_id"]
    },{
      foreignKeyName: "tracking_schedules_organization_id_fkey"
      columns: ["organization_id"]
isOneToOne: true
      referencedRelation: "organizations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "tracking_schedules_study_id_organization_id_fkey"
      columns: ["study_id","organization_id"]
isOneToOne: false
      referencedRelation: "studies"
      referencedColumns: ["id","organization_id"]
    }
                  ]
                }
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "acknowledge_measurement_outbox":
{ Args: { "p_event_id": string,"p_lease_token": string }; Returns: boolean
                           },
"cancel_measurement_run":
{ Args: { "p_organization_id": string,"p_run_id": string }; Returns: boolean
                           },
"claim_measurement_outbox":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"event_id": string,"event_type": string,"lease_expires_at": string,"lease_token": string,"organization_id": string,"payload": Json,"run_id": string
            }[]
                           },
"claim_measurement_tasks":
{ Args: { "p_limit"?: number }; Returns: {
              "attempts": number,"created_at": string,"input": Json,"lease_expires_at": string,"lease_token": string,"organization_id": string,"provider_key": string,"question_id": string,"run_id": string,"target_key": string,"task_id": string
            }[]
                           },
"create_measurement_run":
{ Args: { "p_actor_id": string,"p_idempotency_key": string,"p_organization_id": string,"p_plan": Json,"p_policy": Json,"p_study_version_id": string }; Returns: {
              "created": boolean,"run_id": string
            }[]
                           },
"create_study_version":
{ Args: { "p_actor_id": string,"p_brand_name": string,"p_definition": Json,"p_organization_id": string,"p_study_name": string }; Returns: {
              "brand_id": string,"study_id": string,"study_version_id": string
            }[]
                           },
"due_tracking_runs":
{ Args: { "p_limit"?: number }; Returns: {
              "actor_id": string,"brand_id": string,"cadence": string,"definition": Json,"organization_id": string,"period": string,"study_id": string,"study_version_id": string
            }[]
                           },
"evaluate_operational_alerts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"fail_measurement_outbox":
{ Args: { "p_event_id": string,"p_lease_token": string }; Returns: boolean
                           },
"fail_measurement_task":
{ Args: { "p_error": string,"p_lease_token": string,"p_retry_after_seconds"?: number,"p_task_id": string }; Returns: boolean
                           },
"finish_measurement_task":
{ Args: { "p_lease_token": string,"p_result": Json,"p_task_id": string }; Returns: boolean
                           },
"onboard_organization":
{ Args: { "p_clerk_org_id": string,"p_clerk_user_id": string,"p_name": string }; Returns: string
                           },
"publish_report_snapshot":
{ Args: { "p_comparability_key": string,"p_payload": Json,"p_run_id": string,"p_scoring_version": string }; Returns: string
                           },
"reconcile_measurement_work":
{ Args: { "p_limit"?: number }; Returns: {
              "recovered_outbox": number,"recovered_tasks": number,"stalled_runs": number,"terminal_tasks": number
            }[]
                           },
"reconcile_provider_costs":
{ Args: { "p_from": string,"p_to": string }; Returns: {
              "attempts": number,"billed_usd": number,"connector_id": string,"day": string,"drift_ratio": number,"estimated_usd": number,"unpriced_attempts": number,"unpriced_models": Json
            }[]
                           },
"record_answer_labels":
{ Args: { "p_labels": Json,"p_labels_version": string,"p_model": string,"p_task_id": string }; Returns: boolean
                           },
"record_billed_provider_cost":
{ Args: { "p_billed_usd": number,"p_connector_id": string,"p_day": string,"p_source": string }; Returns: undefined
                           },
"record_snapshot_failure":
{ Args: { "p_reason": string,"p_run_id": string }; Returns: boolean
                           },
"record_tracking_run":
{ Args: { "p_error": string,"p_organization_id": string,"p_period": string,"p_run_id": string }; Returns: boolean
                           },
"set_tracking_schedule":
{ Args: { "p_actor_id": string,"p_cadence": string,"p_organization_id": string,"p_paused": boolean }; Returns: {
              "cadence": string,"last_period": string,"paused": boolean
            }[]
                           },
"settle_measurement_attempt":
{ Args: { "p_attempt": number,"p_error_code": string,"p_lease_token": string,"p_observation": Json,"p_outcome": string,"p_provenance": Json,"p_retry_after_seconds": number,"p_task_id": string,"p_usage": Json }; Returns: boolean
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
  "app_private": {
          Enums: {

          }
        },"public": {
          Enums: {

          }
        }
} as const
