import type { EffectType, Lever, OpportunityTemplateKey } from '@reziproq/shared';

/** Titel der Hebel-Vorlagen (KI-11, Startbestand) */
export const templateTitles: Record<OpportunityTemplateKey, string> = {
  // K4-d.2 (E-K4-21): Prognose gegen Preis, gerechnet aus der Reibung
  forecast_sharing: 'Prognose gegen Preis',
  market_standard: 'Spezifikation auf Marktstandard',
  consignment: 'Konsignationslager',
  volume_bundling: 'Volumen bündeln',
  quality_costs: 'Fehlerkosten senken',
  logistics_bundling: 'Logistik bündeln',
  index_clause: 'Preisgleitklausel nach Index',
  capacity_shortage: 'Kapazität bei Marktengpass sichern',
  tariffs: 'Zölle und Herkunft',
};

/**
 * Teilbare Beschreibung für das JBP-Thema: ohne Zahl, ohne Quelle. Der SRO kann sie vor dem
 * Übernehmen ändern (KI-11, Ablauf 4).
 */
export const templateShareText: Record<OpportunityTemplateKey, string> = {
  forecast_sharing:
    // K4-d.4 (Vorlage K1-Mappe): mit der Bitte um eine Kostenspanne vor dem Termin
    'Wir möchten euch eine rollierende Prognose über 12 Monate geben, damit Eilabrufe wegfallen; im Gegenzug sprechen wir über Preis und Lieferzeit. Was kosten euch Eilabrufe heute? Eine Spanne vor dem Termin reicht uns.',
  market_standard:
    'Wir möchten gemeinsam prüfen, welche Spezifikationen auf einen Marktstandard umgestellt werden können.',
  consignment:
    'Wir möchten ein Konsignationslager prüfen, das Bestand und Abrufe für beide vereinfacht.',
  volume_bundling:
    'Wir möchten Mengen aus mehreren Bereichen bündeln und dafür Staffeln vereinbaren.',
  quality_costs:
    'Wir möchten Fehlerursachen gemeinsam abstellen und Reklamationskosten auf beiden Seiten senken.',
  logistics_bundling: 'Wir möchten Lieferungen bündeln und die Auslastung der Transporte erhöhen.',
  index_clause:
    'Wir möchten den Materialanteil im Preis an einen öffentlichen Index koppeln, damit beide gegen starke Schwankungen abgesichert sind.',
  capacity_shortage:
    'Wir möchten Kapazität für den Fall eines Engpasses im Markt gemeinsam absichern.',
  tariffs: 'Wir möchten Herkunft der Vorprodukte und Zollfolgen gemeinsam prüfen.',
};

/** Wirkung für den Lieferanten, wo sie kein Betrag ist */
export const templateSupplierEffect: Partial<Record<OpportunityTemplateKey, string>> = {
  index_clause: 'Absicherung gegen Anstieg des Index',
};

export { templateAssumptionDefaults as templateAssumptions } from '@reziproq/shared';

/** Beschreibung je fehlender Eingabe für die Datenlücke */
export const dataGapDescriptions: Record<string, string> = {
  annual_volume_cents: 'Volumen beim Lieferanten im Jahr',
  rush_orders: 'Eilabrufe der letzten zwölf Monate (Reibung)',
  cost_per_rush_cents: 'Mehrkosten je Eilabruf beim Lieferanten',
  eligible_quantity: 'Mengen der Teile mit Spezifikation über Standard',
  unit_price_cents: 'Preis je Teil mit Spezifikation über Standard',
  eligible_buyer_inventory_cents: 'Eigener Bestand der Teile des Lieferanten',
  annual_draws: 'Abrufe je Jahr',
  annual_storage_cost_cents: 'Lagerkosten beim Lieferanten',
  supplier_share: 'Anteil des Lieferanten am Bedarf',
  bundled_quantity: 'Mengen je Business Unit, die sich bündeln lassen',
  price_old: 'Preis je Teil heute',
  price_new: 'Staffelpreis bei gebündelter Menge',
  defects_before: 'Reklamationen je Jahr heute',
  cost_per_defect: 'Eigene Kosten je Reklamation',
  defects_after: 'Erwartete Reklamationen nach der Maßnahme',
  supplier_cost_per_defect_cents: 'Kosten je Reklamation beim Lieferanten',
  unit_cost_before: 'Logistikkosten je Lieferung heute',
  unit_cost_after: 'Logistikkosten je Lieferung gebündelt',
  quantity: 'Lieferungen je Jahr',
  utilization: 'Auslastung der Transporte',
  base_index: 'Indexwert bei Preisfestlegung (aus dem Marktumfeld)',
  current_index: 'Indexwert heute (aus dem Marktumfeld)',
  material_share: 'Materialanteil an den Herstellkosten',
  eligible_annual_cost_cents: 'Spend mit dem Lieferanten im letzten Jahr',
  market_utilization: 'Auslastung im Markt',
  own_demand: 'Eigener Bedarf je Woche',
  weekly_loss_cents: 'Kosten einer Woche Lieferausfall',
  capacity_shortfall_risk: 'Wahrscheinlichkeit und Dauer eines Lieferausfalls',
  tariff_before: 'Zollsatz bisher (aus dem Marktumfeld)',
  tariff_after: 'Zollsatz neu (aus dem Marktumfeld)',
  affected_customs_value_cents: 'Zollwert der betroffenen Vorprodukte',
  amount_out_of_range: 'Plausible Eingaben (Ergebnis außerhalb des Wertebereichs)',
};

/**
 * GP-01 (K4-e.5, E-K4-29): Nutzen für beide Seiten als Text ohne Zahl, wenn Reziproq aus einer
 * Entscheidung im JBP eine Initiative des nächsten Plans entwirft (JBP-03 verlangt beide).
 */
export const templateBenefits: Record<OpportunityTemplateKey, { buyer: string; supplier: string }> =
  {
    forecast_sharing: {
      buyer: 'Niedrigerer Preis und kürzere Lieferzeit',
      supplier: 'Planungssicherheit und weniger Eilabrufe',
    },
    market_standard: {
      buyer: 'Niedrigerer Preis je Teil',
      supplier: 'Weniger Sonderteile in der Fertigung',
    },
    consignment: {
      buyer: 'Weniger gebundenes Kapital',
      supplier: 'Planbare Abrufe und weniger Einzellieferungen',
    },
    volume_bundling: { buyer: 'Bessere Staffelpreise', supplier: 'Größere, planbare Lose' },
    quality_costs: { buyer: 'Weniger Reklamationen', supplier: 'Weniger Fehlerkosten' },
    logistics_bundling: {
      buyer: 'Niedrigere Transportkosten',
      supplier: 'Volle Transporte, weniger Fahrten',
    },
    index_clause: {
      buyer: 'Sinkende Materialpreise kommen an',
      supplier: 'Abgesichert gegen steigende Materialpreise',
    },
    capacity_shortage: { buyer: 'Gesicherte Versorgung', supplier: 'Planbare Auslastung' },
    tariffs: { buyer: 'Weniger Zollkosten', supplier: 'Klarheit über Herkunft und Zölle' },
  };

/**
 * WK-01 (K4-f.3, E-K4-34): Wirkung der Initiative, die aus einem Potenzial entsteht. Der Hebel ist
 * die Rechenregel der Engine (PNL-01), mit der der Wertfinder rechnet oder die ihr am nächsten
 * kommt; die Wirkungsart ist die des Potenzials, wo der Hebel sie erlaubt (Engpass: strategisch,
 * zählt in keine Summe).
 */
export const templateImpact: Record<
  OpportunityTemplateKey,
  { lever: Lever; effectType: EffectType; pnlLineKey: string }
> = {
  forecast_sharing: { lever: 'price', effectType: 'ebit', pnlLineKey: 'material' },
  market_standard: { lever: 'price', effectType: 'ebit', pnlLineKey: 'material' },
  consignment: { lever: 'working_capital', effectType: 'cash', pnlLineKey: 'inventory' },
  volume_bundling: { lever: 'price', effectType: 'ebit', pnlLineKey: 'material' },
  quality_costs: { lever: 'quality', effectType: 'ebit', pnlLineKey: 'quality' },
  logistics_bundling: { lever: 'logistics', effectType: 'ebit', pnlLineKey: 'logistics' },
  index_clause: { lever: 'price', effectType: 'ebit', pnlLineKey: 'material' },
  capacity_shortage: { lever: 'risk', effectType: 'strategic', pnlLineKey: 'other_opex' },
  tariffs: { lever: 'cost_avoidance', effectType: 'cost_avoidance', pnlLineKey: 'material' },
};

/** Ziel der Initiative („erreicht, wenn …“), ohne Zahl: Es ist geteilt, sobald die Initiative es ist. */
export const templateGoals: Record<OpportunityTemplateKey, string> = {
  forecast_sharing:
    'Rollierende Prognose über 12 Monate geteilt, Eilabrufe fallen weg, Preis und Lieferzeit neu vereinbart',
  market_standard: 'Spezifikationen auf Marktstandard umgestellt und Preis je Teil neu vereinbart',
  consignment: 'Konsignationslager eingerichtet, Bestand beim Lieferanten',
  volume_bundling: 'Mengen gebündelt und Staffelpreise vereinbart',
  quality_costs: 'Fehlerursachen abgestellt, weniger Reklamationen',
  logistics_bundling: 'Lieferungen gebündelt, Transporte besser ausgelastet',
  index_clause: 'Materialanteil im Preis an einen öffentlichen Index gekoppelt',
  capacity_shortage: 'Kapazität für einen Engpass im Markt abgesichert',
  tariffs: 'Herkunft und Zollfolgen geklärt, Zollkosten gesenkt',
};
