import { Fragment, lazy, Suspense, useId, useState, type MouseEvent } from "react";
import { featurePath, footerRoutes, useRoute } from "../../app/routes";
import { describeHandoff, type ResultContext } from "../../application/result-navigation";
import { toCgpa, toResult, type TargetOutput, type TargetStart } from "../../application/target-navigation";
import { backlog, defaults, hasFilters, type PaperContext } from "../../domain/paper-filters";
import { handoff, libraryKey, resultKey, transfer } from "../../application/progress";
import { emptyHistory, fromResult, rememberTrack } from "../../application/cgpa-entry";
import {
  fields, optionsFor, reconcile, resolve, revisionKey, sameSelection, supports, targetValue,
  type Feature, type Goal, type Offering, type Selection,
} from "../../domain/selection";
import { beta, regression, reviewMode } from "../../infrastructure/catalogue";
import { readPreferences, savePreferences, type Preferences } from "../../infrastructure/storage";
import { CompanionSettings } from "../../ui/companion";
import { AcademicPage, PageHero } from "../../ui/academic";
import { Button } from "../../ui/actions";
import { Dialog } from "../../ui/layers";
import { SettingsContents } from "../../ui/settings";
import { MatrixBackground, PreferenceControls, SettingsPanel, SiteFooter, SiteHeader } from "../../ui/shell";
import { useProgress } from "./use-progress";
import "../../ui/theme.css";
import "../../ui/fonts.css";
import "./homepage.css";

const ResultPage = lazy(() => import("../result/result-page"));
const TargetPage = beta || import.meta.env.MODE === "showcase" || import.meta.env.DEV ? lazy(() => import("../target/target-page")) : null;
const archiveLinks = [
  ["SPPU examination archive", "https://exam.unipune.ac.in/Pages/PreviousQuestionPapers.html"],
  ["SPPU older question papers", "https://www.unipune.ac.in/university_files/old_papers.htm"],
] as const;

function PaperDiscovery() {
  return <section className="preview-card preview-selection" aria-labelledby="paper-discovery">
    <h2 id="paper-discovery">Find previous question papers</h2>
    <p>Choose your exam session on the university website. Links open in a new tab.</p>
    {archiveLinks.map(([label, href]) =>
      <a key={href} className="ui-button" data-variant="secondary" data-compact
        href={href} target="_blank" rel="noopener noreferrer">{label}</a>)}
  </section>;
}

const CgpaPage = lazy(() => import("../cgpa/cgpa-page"));
const InformationPage = lazy(() => import("./information"));

function follow(event: MouseEvent<HTMLAnchorElement>, navigate: () => void) {
  if (event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  navigate();
}

export function Homepage() {
  const { route, navigate, resumeSelection } = useRoute();
  const { feature, footer, destination } = route;
  const [preferences, setPreferences] = useState(readPreferences);
  const { accent, appearance, pet, showPet, sound } = preferences.value;
  const [settingsOpen, setSettingsOpen] = useState(false);
  const settingsId = useId();
  const [conflict, setConflict] = useState<Feature | null>(null);
  const [receipt, setReceipt] = useState("");
  const [incompatible, setIncompatible] = useState(false);
  const [pending, setPending] = useState<{ description: string; proceed: () => void } | null>(null);
  const [targetStart, setTargetStart] = useState<TargetStart | null>(null);
  const [incoming, setIncoming] = useState<ResultContext | null>(null);
  const [paperContext, setPaperContext] = useState<PaperContext | null>(null);
  const [reportPaper, setReportPaper] = useState<string>();
  const state = useProgress();
  const { progress, catalogue } = state;
  const ready = catalogue.status === "ready";
  const rows = ready ? catalogue.rows : [];
  const available = rows.some(item => supports(item, feature));
  const selection = progress.selections[feature] ?? {};
  const row = resolve(rows, feature, selection);
  const browsing = rows.some(item => item.homepage.source === "working");
  const working = browsing && rows.find(item => fields.every(field => item.selection[field] === selection[field]));
  const key = row && revisionKey(row);
  const firstSemester = row?.homepage.semesterId.ordinal === 1;
  const goal: Goal = (key && progress.goals[key]) || { type: firstSemester ? "SGPA" : "CGPA", text: "" };
  const value = row && targetValue(row, goal);
  const context = handoff(rows, feature, selection, goal);
  const activePet = showPet ? pet : null;
  const warning = [preferences.warning, state.storageWarning].filter(Boolean).join(" ");
  const home = feature === "Result" ? "/" : featurePath(feature);
  const request = () => navigate("/request-programme");

  function change(patch: Partial<Preferences>) {
    const value = { ...preferences.value, ...patch };
    setPreferences({ value, warning: savePreferences(value) });
  }

  function select(next: Selection, nextFeature = feature) {
    if (destination && feature === "PYQs" && nextFeature === feature && !row) resumeSelection();
    const compatible = reconcile(rows, nextFeature, next);
    setIncompatible(!sameSelection(next, compatible));
    if (nextFeature === "PYQs" && !sameSelection(compatible, progress.selections.PYQs ?? {})) setPaperContext(null);
    const nextRow = resolve(rows, nextFeature, compatible);
    let goals = progress.goals;
    // A semester change within a programme may carry a valid goal, never a previous calculation.
    if (feature === "Target" && nextFeature === feature && row && nextRow && value !== undefined
        && fields.every(field => field === "semesterId" || selection[field] === compatible[field])) {
      const nextKey = revisionKey(nextRow);
      const candidate: Goal = nextRow.homepage.semesterId.ordinal === 1 ? { ...goal, type: "SGPA" } : goal;
      if (!goals[nextKey] && targetValue(nextRow, candidate) !== undefined) goals = { ...goals, [nextKey]: candidate };
    }
    setIncoming(null);
    setTargetStart(null);
    const cgpa = nextFeature === "CGPA" && nextRow?.homepage.planning
      ? rememberTrack(progress.cgpa ?? emptyHistory, nextRow) : progress.cgpa;
    state.update({ ...progress, goals, cgpa, selections: { ...progress.selections, [nextFeature]: compatible } });
  }

  function replaceSelection(target: Feature, row: Offering) {
    const previous = progress.selections[target];
    return !!previous && fields.some(key => previous[key] && row.selection[key] !== previous[key]);
  }

  function openTarget(row: Offering, source?: ResultContext, confirmed = false) {
    const history = progress.cgpa ?? emptyHistory;
    const recovery = source?.source === row ? source.entry : undefined;
    const prior = source && !recovery ? fromResult(history, source.source, source.result) : null;
    if (source && !recovery && !prior) return;
    const goalKey = revisionKey(row);
    const saved = progress.targets?.[resultKey(row)] || progress.goals[goalKey]?.text;
    if (!confirmed && (replaceSelection("Target", row) || saved || recovery)) {
      const description = [
        recovery && "Use this semester’s choices, qualifying results and locked marks for hypothetical planning. Unlocked marks may change. This cannot establish reassessment eligibility.",
        saved && "Continuing with a new goal will replace the existing plan for this semester.",
        !recovery && "Continue with the selected semester and compatible SGPA history.",
      ].filter(Boolean).join(" ");
      setPending({ description, proceed: () => openTarget(row, source, true) });
      return;
    }
    setTargetStart({ row, history: prior ? prior.history : history, ...(recovery && { recovery }) });
    setIncoming(source ?? null);
    setIncompatible(false);
    state.update({ ...progress, selections: { ...progress.selections, Target: row.selection },
      goals: { ...progress.goals, [goalKey]: { type: recovery ? "SGPA" : "CGPA", text: "" } } });
    navigate("/target");
  }

  function leaveTarget(output: TargetOutput, confirmed = false) {
    const { feature, row } = output;
    const id = resultKey(row);
    const cgpa = feature === "CGPA" && toCgpa(rows, progress.cgpa ?? emptyHistory, output);
    if (feature === "CGPA" && !cgpa) return;
    if (!confirmed && (replaceSelection(feature, row) || (cgpa && cgpa.confirm) || (feature === "Result" && progress.results?.[id]))) {
      setPending({ description: feature === "Result"
        ? "Replace the marks, elective choices and locks for this semester with your current marks plan?"
        : "Continue with your applied estimates? Matching SGPA entries and locks may be replaced.",
        proceed: () => leaveTarget(output, true) });
      return;
    }
    state.update({ ...progress, selections: { ...progress.selections, [feature]: row.selection },
      ...(cgpa ? { cgpa: cgpa.history } : { results: { ...progress.results, [id]: toResult(output.state.entry) } }) });
    setIncoming(null);
    setTargetStart(null);
    navigate(featurePath(feature), true);
  }

  function openPapers(row: Offering, failed: string[] = [], selected: string[] = [], confirmed = false) {
    if (!supports(row, "PYQs")) return;
    const id = libraryKey(row);
    const filters = progress.libraries?.[id] ?? defaults;
    if (!confirmed && (replaceSelection("PYQs", row) || (failed.length && hasFilters(filters) && filters.subject !== backlog))) {
      setPending({ description: "Use this semester and its subject context in your PYQ library? Your calculations will be kept.",
        proceed: () => openPapers(row, failed, selected, true) });
      return;
    }
    setPaperContext({ key: id, failed, selected });
    state.update({ ...progress, selections: { ...progress.selections, PYQs: row.selection },
      libraries: { ...progress.libraries, [id]: failed.length ? { ...defaults, subject: backlog } : filters } });
    setIncoming(null);
    setIncompatible(false);
    navigate("/pyqs", true);
  }

  function openRelated(next: ResultContext, confirmed = false) {
    const { feature: target, row } = next.action;
    if (target === "PYQs") return openPapers(row, next.result.status === "fail" ? next.result.failedIds : []);
    if (target === "Target" && row.homepage.planning) return openTarget(row, next);
    const importing = target === "CGPA" && row.homepage.planning;
    const transfer = importing && fromResult(progress.cgpa ?? emptyHistory, row, next.result);
    if (importing && !transfer) return;
    if (!confirmed && ((transfer && transfer.confirm) || replaceSelection(target, row))) {
      setPending({ description: importing
        ? "Continue to replace this semester’s SGPA and lock with your unlocked Result estimate. Other semesters will be kept."
        : `Continue to use this selection in ${target}. Your other saved configurations will be kept.`,
        proceed: () => openRelated(next, true) });
      return;
    }
    state.update({ ...progress, ...(transfer && { cgpa: transfer.history }),
      selections: { ...progress.selections, [target]: row.selection } });
    setIncompatible(false);
    setIncoming(importing ? null : next);
    setPending(null);
    navigate(featurePath(target), target !== "Target");
  }

  function switchFeature(next: Feature, confirmed = false) {
    if (next === feature) return;
    if (ready) {
      const incoming = transfer(rows, progress, feature, next);
      if (incoming.confirm && !confirmed) {
        setConflict(next);
        return;
      }
      select(incoming.selection, next);
      setIncompatible(incoming.lost);
    }
    navigate(featurePath(next), false, false);
  }

  function changeGoal(next: Goal) {
    if (key && (goal.text !== next.text || goal.type !== next.type)) {
      state.update({ ...progress, goals: { ...progress.goals, [key]: next } });
    }
  }

  const controls = <PreferenceControls showPet={showPet} setShowPet={showPet => change({ showPet })}
    appearance={appearance} setAppearance={appearance => change({ appearance })} />;
  const message = incoming && incoming.action.feature === feature && row === incoming.action.row
    ? <p role="status" className="home-status">{describeHandoff(incoming)}</p> : null;

  return (
    <CompanionSettings.Provider value={{ enabled: !settingsOpen && !(feature === "PYQs" && destination),
      sound, view: [feature, footer, destination, route.paper].join("/") }}>
    <div id="top" className="site-page" data-accent={accent} data-appearance={appearance}>
      <MatrixBackground appearance={appearance} />
      <SiteHeader homeHref={home} accent={accent} settingsId={settingsId} controls={controls}
        onHomeClick={event => follow(event, () => navigate(home))}
        notice={(beta || reviewMode) && <small className="fixture-label">{beta ? "Open beta · Estimates may be inaccurate" : regression ? "Development fixtures · Sample data only" : "Private review · Academic verification pending"}</small>} />
      <SettingsPanel id={settingsId} onOpenChange={setSettingsOpen}>
        <SettingsContents open={settingsOpen} accent={accent} setAccent={accent => change({ accent })}
          pet={pet} setPet={pet => change({ pet })} sound={sound} setSound={sound => change({ sound })}
          preferenceControls={controls} remember={state.remember} setRemember={state.setRemember}
          progressReady={ready}
          notice={<p className="settings-preview-note" role="status">{warning || "Sound depends on your browser. Reduced motion keeps your pet still."}</p>}
          onClearProgress={() => {
            document.getElementById(settingsId)?.hidePopover();
            setIncoming(null);
            setTargetStart(null);
            setPaperContext(null);
            setReportPaper(undefined);
            state.clear();
            setIncompatible(false);
            navigate("/");
          }} />
      </SettingsPanel>
      {warning && !settingsOpen && <p role="status" className="site-gutters home-status">{warning}</p>}
      {receipt && <div className="home-status site-gutters">
        <span role="status">{receipt}</span>
        <button type="button" onClick={() => setReceipt("")}>Dismiss</button>
      </div>}
      {footer
        ? <Suspense fallback={<main className="site-gutters" role="status">Loading…</main>}>
            <InformationPage paper={reportPaper} key={footer} page={footer} pet={activePet} accent={accent}
              onReceipt={message => { setReceipt(message); navigate(home); }}
              prefill={Object.fromEntries(fields.flatMap(field => {
                const option = optionsFor(rows, feature, selection, field).find(item => item.value === selection[field]);
                return option ? [[field, option.label]] : [];
              }))} />
          </Suspense>
        : destination && context
          ? context.feature === "Result"
            ? <Suspense fallback={<main role="status" className="site-gutters">Loading subjects…</main>}>
                <ResultPage key={resultKey(context.row)} row={context.row} rows={rows} settingsOpen={settingsOpen}
                  pet={activePet} saved={progress.results?.[resultKey(context.row)]}
                  onChange={entry => {
                    setIncoming(null);
                    if (paperContext?.key === libraryKey(context.row)) setPaperContext(null);
                    state.update({ ...progress, results: { ...progress.results, [resultKey(context.row)]: entry } });
                  }}
                  onEdit={() => navigate("/")} onNavigate={openRelated} />
              </Suspense>
            : context.feature === "CGPA" && context.row.homepage.planning
              ? <Suspense fallback={<main role="status" className="site-gutters">Loading semesters…</main>}>
                  <CgpaPage key={resultKey(context.row)} row={context.row} rows={rows} pet={activePet}
                    history={progress.cgpa ?? emptyHistory} outdated={state.outdated}
                    onChange={cgpa => state.update({ ...progress, cgpa })}
                    onTarget={row => openTarget(row)} onEdit={() => navigate(home)} />
                </Suspense>
            : TargetPage && context.feature === "Target" && context.row.homepage.planning && context.target
              ? <Suspense fallback={<main role="status" className="site-gutters">Loading subjects…</main>}>
                  <TargetPage key={resultKey(context.row)} row={context.row} rows={rows} pet={activePet}
                    settingsOpen={settingsOpen} start={goal}
                    incoming={targetStart?.row === context.row ? targetStart : null}
                    history={progress.cgpa ?? emptyHistory} saved={progress.targets?.[resultKey(context.row)]}
                    onChange={plan => {
                      if (paperContext?.selected.length && paperContext.key === libraryKey(context.row)) setPaperContext(null);
                      setIncoming(null);
                      setTargetStart(null);
                      state.update({ ...progress, targets: { ...progress.targets, [resultKey(context.row)]: plan },
                        goals: { ...progress.goals, [revisionKey(context.row)]: plan.start } });
                    }}
                    onPapers={ids => openPapers(context.row, [], ids)}
                    onEdit={() => navigate(home)} onNavigate={leaveTarget} />
                </Suspense>
            : <main className="preview-main site-gutters">
              <PageHero pet={activePet} title={feature}
                description="Your academic details are ready. This feature is not available yet." />
              <section className="preview-card preview-selection" aria-label="Academic Details">
                <p>{fields.map(field => context.row.homepage[field].label).join(" · ")}</p>
                {message}
                {context.target && <p>Target {context.target.type} · {context.target.value.toFixed(2)}</p>}
                <Button variant="secondary" onClick={() => navigate(home)}>Edit Academic Details</Button>
              </section>
            </main>
          : <AcademicPage pet={activePet} feature={feature} onFeature={switchFeature}
              selection={selection} options={field => optionsFor(rows, feature, selection, field)}
              onSelect={(field, value) => select({ ...selection, [field]: value })} onRequest={request}
              firstSemester={firstSemester} scale={row?.homepage.capabilities.Target}
              targetType={goal.type} onType={type => changeGoal({ ...goal, type })}
              goal={value !== undefined ? { status: "valid", value, text: goal.text }
                : { status: goal.text ? "invalid" : "incomplete", text: goal.text }}
              onGoal={draft => changeGoal({ ...goal, text: draft.text })}
              paperDiscovery={beta && feature === "PYQs" ? <PaperDiscovery /> : undefined}
              busy={!ready} unavailable={!available} onProceed={() => {
                if (context) navigate(featurePath(feature), true);
              }}>
              {message}
              {(!ready || state.outdated || incompatible || !available || working) && <div className="home-status" role="status">
                {catalogue.status === "loading" ? "Loading academic details…"
                  : catalogue.status === "failed" ? <>Could not load academic details. <button type="button" onClick={state.retry}>Retry</button></>
                  : browsing && !incompatible && !state.outdated && available
                    ? working && working.homepage.review
                  : <>
                    {state.outdated || incompatible
                      ? "Some details are no longer compatible. Review your selection. "
                      : !available
                        ? "No verified academic configurations are available yet. "
                        : null}
                    <button type="button" onClick={request}>Request a Programme</button>
                  </>}
              </div>}
            </AcademicPage>}
      <SiteFooter>
        <p className="academic-attribution">Academic information and previous question paper references are sourced from Savitribai Phule Pune University (SPPU). Graduatz is an independent academic planning tool and is not affiliated with or endorsed by SPPU.</p>
        <nav aria-label="Footer">
          {Object.entries(footerRoutes).map(([path, label]) => (
            <Fragment key={path}>
              <a href={path} aria-current={footer === path ? "page" : undefined}
                onClick={event => follow(event, () => { setReportPaper(undefined); navigate(path); })}>{label}</a>
              {path !== "/privacy" && <span aria-hidden="true">•</span>}
            </Fragment>
          ))}
        </nav>
      </SiteFooter>
      <Dialog open={!!pending} title="Replace academic details?"
        description={pending?.description ?? ""}
        onClose={() => setPending(null)} actions={<>
          <Button variant="secondary" onClick={() => setPending(null)}>Cancel</Button>
          <Button onClick={() => { setPending(null); pending?.proceed(); }}>Continue</Button>
        </>} />
      <Dialog open={!!conflict} title="Replace academic details?"
        description={`Continue to use your current selection in ${conflict}. Your other saved configurations will be kept.`}
        onClose={() => setConflict(null)}
        actions={<>
          <Button variant="secondary" onClick={() => setConflict(null)}>Cancel</Button>
          <Button onClick={() => { if (conflict) switchFeature(conflict, true); setConflict(null); }}>Continue</Button>
        </>} />
    </div>
    </CompanionSettings.Provider>
  );
}
