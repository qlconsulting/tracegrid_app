import { latestOpenAiGpt } from "../../../../lib/tracegrid/runtime/teable-model"

export type CatalogModel = {
  model?: string
  label?: string
  isInstance?: boolean
  tags?: string[]
}

export type ModelCatalog = {
  models?: CatalogModel[]
  defaults?: {
    sm?: string
    md?: string
    lg?: string
  }
}

export const NO_ELIGIBLE_TEABLE_MODEL_ERROR =
  "No Teable-credit model is available in the current catalog. Enable a Teable system model or contact your Teable administrator; BYOK models cannot be used by AxiomForge."

export function selectTeableCreditModel(catalog: ModelCatalog) {
  const eligibleModels = (catalog.models ?? []).filter(
    (entry): entry is CatalogModel & { model: string } =>
      entry.isInstance === true && typeof entry.model === "string" && entry.model.trim().length > 0,
  )

  if (eligibleModels.length === 0) {
    throw new Error(NO_ELIGIBLE_TEABLE_MODEL_ERROR)
  }

  const latest = latestOpenAiGpt(eligibleModels, catalog.defaults)
  if (latest) return latest.model

  const eligibleModelKeys = new Set(eligibleModels.map((entry) => entry.model))
  const preferredDefaults = [catalog.defaults?.lg, catalog.defaults?.md, catalog.defaults?.sm]
  const preferredEligibleModel = preferredDefaults.find(
    (model): model is string => typeof model === "string" && eligibleModelKeys.has(model),
  )

  return preferredEligibleModel ?? eligibleModels[0].model
}
