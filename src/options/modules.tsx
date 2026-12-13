// Page d'un module : un onglet « Général » (module actif, domaines, aperçu des
// fonctionnalités), puis un onglet par fonctionnalité. L'onglet courant est dans
// l'adresse : #module-<id>/<fonctionnalité>.
import type { FeatureDef, ModuleDef } from "../modules/types";
import type { Settings } from "../shared/settings";
import { Field, Switch } from "../ui/components";
import { FeatureAccessRow, FeatureOptions } from "./features";
import { DomainList, releaseAccess, set, type SectionProps } from "./shared";

const tabName = (f: FeatureDef) => f.tab ?? f.name;
const hasSettings = (f: FeatureDef) => !!(f.options?.length || f.siteKeys || f.access);

export function ModuleSection(props: SectionProps & { module: ModuleDef }) {
  const { module, settings } = props;
  const ms = settings.modules[module.id]!;
  const features = module.features.filter((f) => !f.required);
  const feature = features.find((f) => f.id === props.sub);
  const base = `#module-${module.id}`;

  return (
    <>
      <div class="tabs" role="tablist">
        <a href={base} role="tab" aria-selected={!feature} class={feature ? "tab" : "tab active"}>
          Général
        </a>
        {features.map((f) => {
          const on = ms.enabled && (ms.features[f.id]?.enabled ?? false);
          return (
            <a
              key={f.id}
              href={`${base}/${f.id}`}
              role="tab"
              aria-selected={f === feature}
              class={`tab${f === feature ? " active" : ""}${on ? "" : " off"}`}
              title={on ? f.name : `${f.name} (coupée)`}
            >
              {tabName(f)}
            </a>
          );
        })}
      </div>
      {feature ? (
        <FeatureTab module={module} feature={feature} settings={settings} />
      ) : (
        <ModuleGeneral module={module} features={features} settings={settings} base={base} />
      )}
    </>
  );
}

function ModuleGeneral(props: { module: ModuleDef; features: FeatureDef[]; settings: Settings; base: string }) {
  const { module, settings } = props;
  const ms = settings.modules[module.id]!;
  return (
    <>
      <Field label="Module" help="Coupé : aucune de ses fonctionnalités ne s'applique.">
        <Switch label="Actif" checked={ms.enabled} onChange={(v) => set((s) => (s.modules[module.id]!.enabled = v))} />
      </Field>
      <Field label="Domaines" help="Le site change d'adresse ? Ajoute la nouvelle ici.">
        <DomainList
          domains={ms.domains}
          needsAccess
          empty="Aucun domaine : le module ne s'applique nulle part."
          onAdd={(d) =>
            set((s) => {
              const list = s.modules[module.id]!.domains;
              if (!list.includes(d)) list.push(d);
            })
          }
          onRemove={(d) => {
            set((s) => {
              const m = s.modules[module.id]!;
              m.domains = m.domains.filter((x) => x !== d);
            });
            releaseAccess(settings, d);
          }}
        />
      </Field>

      <h3 class="field-section">Fonctionnalités</h3>
      {props.features.map((f) => (
        <Field key={f.id} label={tabName(f)} help={f.description} disabled={!ms.enabled}>
          <div class="row">
            <FeatureSwitch module={module} feature={f} settings={settings} />
            {hasSettings(f) && <a href={`${props.base}/${f.id}`}>Réglages →</a>}
          </div>
        </Field>
      ))}
    </>
  );
}

function FeatureSwitch(props: { module: ModuleDef; feature: FeatureDef; settings: Settings; label?: string }) {
  const { module, feature: f } = props;
  const ms = props.settings.modules[module.id]!;
  return (
    <Switch
      label={props.label}
      ariaLabel={props.label ? undefined : f.name}
      checked={ms.features[f.id]?.enabled ?? false}
      disabled={!ms.enabled}
      onChange={(v) => set((s) => (s.modules[module.id]!.features[f.id]!.enabled = v))}
    />
  );
}

function FeatureTab(props: { module: ModuleDef; feature: FeatureDef; settings: Settings }) {
  const { module, feature: f, settings } = props;
  const ms = settings.modules[module.id]!;
  const fs = ms.features[f.id]!;
  const disabled = !ms.enabled || !fs.enabled;
  return (
    <>
      <p class="dim">{f.description}</p>
      {!ms.enabled && <p class="warn">Le module est coupé (onglet Général) : ces réglages n'ont pas d'effet.</p>}
      <Field label="Fonctionnalité">
        <FeatureSwitch module={module} feature={f} settings={settings} label="Activée" />
      </Field>
      {f.access && <FeatureAccessRow access={f.access} values={fs.values} disabled={disabled} />}
      {f.options?.length || f.siteKeys ? (
        <FeatureOptions
          options={f.options ?? []}
          siteKeys={f.siteKeys}
          values={fs.values}
          disabled={disabled}
          onChange={(id, value) => set((s) => (s.modules[module.id]!.features[f.id]!.values[id] = value))}
        />
      ) : null}
      {!hasSettings(f) && <p class="dim">Pas d'autre réglage.</p>}
    </>
  );
}
