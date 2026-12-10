import FavoritesByYear, {type Favorites} from "./FavoritesByYear";
import ResponsiveNavigation from "./ResponsiveNavigation";
import Stacks from "./Stacks";
import { Layers as StacksIcon } from "lucide-react";
import Schedule from "./Schedule";
import SeasonalPlanner from "./SeasonalPlanner";
import { CalendarHeart, Trophy, House, Settings, SlidersHorizontal, Upload, type LucideIcon } from "lucide-react";
import { FeedIcon, ChallengesIcon, ScheduleIcon, SeasonalIcon, AskIcon, StatisticsIcon } from "./NavigationIcons";
import { Brand, BRAND_TAGLINE } from "./Brand";
import {readBackupHistory,saveBackupCheckpoint,type WorkspaceCheckpoint} from "./backupHistory";
import { normalizeCandidateAnimeIds, validCandidateAnimeIds } from "./criteriaPacks.js";
import {CommentInbox} from "./FeedComments";
import AskInbox from "./AskInbox";
import AnimeStatistics from "./AnimeStatistics";
import PublicPage, { publicPageSlug, type Publication } from "./PublicPage";
import AnimeFeed, { type FeedPost } from "./AnimeFeed";
import { publicFeed } from "./animeFeed.js";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Challenge, Mission, ValidationRule, ValidationResult, RuleCondition, RuleGroup, RuleOperator, CriteriaPack } from "./types";
import { createSyncCode, decryptWorkspace, deriveWorkspaceAuthKey, encryptWorkspace, hashWorkspaceSnapshot, parseSyncCode, signWorkspaceUpdate, type CloudWorkspaceRecord } from "./cloudSync.js";
import { decideCloudSync } from "./syncPolicy.js";
import { evaluateAutomaticRule as evaluateAutomaticRuleCore, evaluateMixedRule as evaluateMixedRuleCore, isValidRuleNumericValue } from "./rules.js";
import { addFromBackup, previewBackup, selectBackupContent, createBackupPayload, restoreBackupPayload, validateBackup, validateStoredWorkspace, isValidDateOnly } from "./backup.js";
import { preserveRecoveryCopy, validateRecoveryPayload, getRecoverySyncMetadata } from "./recovery.js";
import { calculateChallengeStats } from "./stats.js";
import { validateCommandBundle } from "./commands.js";
import { validateOfficialPack } from "./officialPack.js";
import { createRuleTemplateSnapshot, hasLinkedTemplateDrift } from "./templates.js";
import { archiveChallenge, createChallengeRecord, migrateWorkspaceChallenges, restoreChallenge } from "./challenges.js";
import { calculateMissionProgress, calculateObjectiveProgress, checkAnimeReuse } from "./missionEngine.js";
import { NINETIES_CRITERIA, NINETIES_DIFFICULTIES } from "./ninetyCriteria";
import { parseHistoricalAwcBbcode } from "./historicalAwc.js";

type Entry = { node?: { id: number; title: string; type?: string; media_type?: string; alternative_titles?: { en?: string; ja?: string; synonyms?: string[] }; status?: string; rating?: string; nsfw?: string; rank?: number; num_scoring_users?: number; average_episode_duration?: number; start_date?: string; end_date?: string; start_season?: { year?: number; season?: string }; num_episodes?: number; genres?: Array<{name?:string}>; studios?: Array<{name?:string}>; source?: string; mean?: number; num_list_users?: number; popularity?: number; main_picture?: { medium?: string } }; list_status?: { status?: string; score?: number; num_episodes_watched?: number; start_date?: string | null; finish_date?: string | null; updated_at?: string }; };
type Section = "Favorites by Year" | "Stacks" | "Seasonal" | "Schedule" | "Ask Peco" | "Anime Feed" | "Dashboard" | "Config" | "Challenges" | "Stats" | "Import" | "Settings";
type Category = { id: string; challengeId?: string; name: string; kind: "official"|"custom"; order: number; description?: string };
type RuleTemplate = { id:string; name:string; rule:ValidationRule; createdAt:string };
type ActivityEntry = { id:string; challengeId?:string; type:"mission"|"category"|"assignment"|"validation"|"backup"|"official"|"template"|"date"|"command"|"challenge"; title:string; detail:string; at:string; kind?:string; missionId?:string; categoryId?:string; animeId?:number };
type DateOverride = { startDateOriginal?:string|null; finishDateOriginal?:string|null; startDateEdited?:string|null; finishDateEdited?:string|null };
type CommandAction = "navigate"|"sync"|"new-mission"|"new-category"|"backup"|"copy-text"|"cloud-sync";
type CommandProfile = { id:string; name:string; description?:string };
type QuickCommand = { id:string; name:string; action:CommandAction; target?:Section; scope:"global"|"profile"; profileId?:string; favorite:boolean; payload?:string };
type CloudConflict = { version:number; record:CloudWorkspaceRecord };
const sections: { name: Section; Icon: LucideIcon }[] = [
  { name: "Schedule", Icon: ScheduleIcon },
  { name: "Seasonal", Icon: SeasonalIcon },
  { name: "Stacks", Icon: StacksIcon },
  { name: "Anime Feed", Icon: FeedIcon },
  { name: "Ask Peco", Icon: AskIcon },
  { name: "Dashboard", Icon: House },
  { name: "Config", Icon: SlidersHorizontal },
  { name: "Challenges", Icon: ChallengesIcon },
  { name: "Stats", Icon: StatisticsIcon },
  { name: "Favorites by Year", Icon: CalendarHeart },
  { name: "Import", Icon: Upload },
  { name: "Settings", Icon: Settings }
];
const isPreviewHost = window.location.hostname.startsWith("awc2027vonpeco-preview-");
const workerUrl = isPreviewHost || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1" ? "https://mal-awc2027-staging.madcapsoru.workers.dev" : "https://mal-awc2027.madcapsoru.workers.dev";
const cloudWorkerUrl = isPreviewHost || window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
  ? "https://awc2027-sync-staging.madcapsoru.workers.dev"
  : "https://vonpeco-challenges-sync.madcapsoru.workers.dev";
const storageKey = "awc2027-vonpeco-workspace-v1";
export function hasLocalWorkspace() {
  try {
    return Boolean(parseSyncCode(JSON.parse(localStorage.getItem(storageKey) ?? "{}")?.syncCode ?? ""));
  } catch {
    return false;
  }
}

async function requestPublicFeed(slug: string, syncCode: string, post?: FeedPost) {
  const code = parseSyncCode(syncCode);
  if (!code) throw new Error("Configurá la sincronización cifrada para publicar.");
  const publicPost = post && publicFeed([post])[0];
  if (post && !publicPost) throw new Error("Revisá los datos de la publicación.");
  const updatedAt = new Date().toISOString();
  const payload = { action: post ? "publish" : "verify", post: publicPost };
  const authKey = await deriveWorkspaceAuthKey(code.secret);
  const auth = await signWorkspaceUpdate(authKey, 0, {updatedAt, iv: "feed:" + slug, ciphertext: JSON.stringify(payload)});
  const response = await fetch(cloudWorkerUrl + "/api/publication?id=" + encodeURIComponent(code.id), {
    method: "POST",
    headers: {"Content-Type":"application/json"},
    body: JSON.stringify({slug, updatedAt, payload, auth}),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || "No se pudo publicar en el feed.");
  return result as {ok: true; publication?: Publication};
}

const criteriaDifficultyKey = storageKey+".90s-difficulty";
function isRecord(value:unknown):value is Record<string,any>{return typeof value==="object"&&value!==null&&!Array.isArray(value);}
function isEntry(value:unknown):boolean{return isRecord(value)&&isRecord(value.node)&&Number.isInteger(value.node.id)&&value.node.id>0&&typeof value.node.title==="string";}
function isCategory(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&!!value.id.trim()&&typeof value.name==="string"&&!!value.name.trim()&&(value.challengeId===undefined||typeof value.challengeId==="string");}
function isRuleCondition(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.field==="string"&&["equals","not_equals","contains","greater_than","less_than","after","before","is_present"].includes(value.operator)&&(value.value===undefined||["string","number","boolean"].includes(typeof value.value));}
function isRuleGroup(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&["AND","OR"].includes(value.combinator)&&Array.isArray(value.conditions)&&value.conditions.every((item:unknown)=>isRuleGroup(item)||isRuleCondition(item));}
function isValidationRule(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.name==="string"&&["automatic","manual","mixed"].includes(value.mode)&&(value.mode==="manual"||isRuleGroup(value.logic)||isRuleCondition(value.condition))&&(value.templateId===undefined||typeof value.templateId==="string");}
function isValidationResult(value:unknown):boolean{return isRecord(value)&&typeof value.ruleId==="string"&&["passed","failed","pending","needs_review"].includes(value.status)&&(value.manualConfirmed===undefined||typeof value.manualConfirmed==="boolean");}
function isMission(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&!!value.id.trim()&&(value.challengeId===undefined||typeof value.challengeId==="string")&&typeof value.categoryId==="string"&&!!value.categoryId.trim()&&typeof value.title==="string"&&typeof value.description==="string"&&Array.isArray(value.requirements)&&value.requirements.every(isValidationRule)&&(value.objectives===undefined||Array.isArray(value.objectives)&&value.objectives.every((objective:any)=>isRecord(objective)&&typeof objective.id==="string"&&Number.isInteger(objective.targetCount)&&objective.targetCount>0&&["anime","episodes"].includes(objective.unit)&&["assigned","completed"].includes(objective.scope??"assigned")&&(objective.criteria===undefined||isRuleGroup(objective.criteria))))&&Array.isArray(value.assignedAnimeIds)&&value.assignedAnimeIds.every((id:unknown)=>Number.isInteger(id)&&Number(id)>0)&&new Set(value.assignedAnimeIds).size===value.assignedAnimeIds.length&&["unassigned","in_progress","completed","pending_validation","needs_attention"].includes(value.status)&&(value.validationResults===undefined||Array.isArray(value.validationResults)&&value.validationResults.every(isValidationResult)&&new Set(value.validationResults.map((item:any)=>item.ruleId)).size===value.validationResults.length&&value.validationResults.every((item:any)=>value.requirements.some((rule:any)=>rule.id===item.ruleId)))&&(value.assignmentHistory===undefined||Array.isArray(value.assignmentHistory)&&value.assignmentHistory.every((item:any)=>isRecord(item)&&Number.isInteger(item.animeId)&&item.animeId>0&&["assigned","removed"].includes(item.action)&&typeof item.at==="string"&&!Number.isNaN(Date.parse(item.at))));}
function isRuleTemplate(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.name==="string"&&isValidationRule(value.rule)&&typeof value.createdAt==="string";}
function isCriteriaPack(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.challengeId==="string"&&typeof value.title==="string"&&typeof value.originalText==="string"&&Array.isArray(value.criteria)&&value.criteria.every((item:unknown)=>isRecord(item)&&typeof item.id==="string"&&typeof item.title==="string"&&typeof item.sourceText==="string"&&["automatic","manual","mixed"].includes(item.validationMode)&&Array.isArray(item.difficulty)&&Array.isArray(item.assignedAnimeIds)&&item.assignedAnimeIds.every((id:unknown)=>Number.isInteger(id)&&Number(id)>0)&&validCandidateAnimeIds(item.candidateAnimeIds,item.assignedAnimeIds)&&(item.validationResult===undefined||item.validationResult===null||isValidationResult(item.validationResult))&&Array.isArray(item.evidenceIds))&&typeof value.createdAt==="string"&&typeof value.updatedAt==="string";}
function isDateOverride(value:unknown):boolean{return isRecord(value)&&["startDateOriginal","finishDateOriginal","startDateEdited","finishDateEdited"].every(key=>isValidDateOnly(value[key]));}
function isActivityEntry(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&(value.challengeId===undefined||typeof value.challengeId==="string")&&["mission","category","assignment","validation","backup","official","template","date","command","challenge"].includes(value.type)&&typeof value.title==="string"&&typeof value.detail==="string"&&typeof value.at==="string";}
function isCommandProfile(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.name==="string";}
function isQuickCommand(value:unknown):boolean{return isRecord(value)&&typeof value.id==="string"&&typeof value.name==="string"&&["navigate","sync","cloud-sync","new-mission","new-category","backup","copy-text"].includes(value.action)&&["global","profile"].includes(value.scope)&&typeof value.favorite==="boolean"&&(value.action!=="copy-text"||typeof value.payload==="string")&&(value.action!=="navigate"||sections.some(section=>section.name===value.target))&&(value.scope!=="profile"||typeof value.profileId==="string")&&(value.profileId===undefined||typeof value.profileId==="string");}


type RuleTreeProps={group:RuleGroup;onChange:(group:RuleGroup)=>void;depth?:number};
function RuleTreeEditor({group,onChange,depth=0}:RuleTreeProps){
  function update(index:number,next:RuleCondition|RuleGroup){onChange({...group,conditions:group.conditions.map((item,i)=>i===index?next:item)});}
  function addCondition(){onChange({...group,conditions:[...group.conditions,{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]});}
  function addGroup(){onChange({...group,conditions:[...group.conditions,{id:crypto.randomUUID(),combinator:"AND",conditions:[{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]}]});}
  return <div className="rule-tree-group" style={{marginLeft:depth?14:0}}>
    <div className="rule-tree-heading"><b>{depth?"Subgrupo":"Grupo principal"}</b><select aria-label="Combinación de condiciones" value={group.combinator} onChange={e=>onChange({...group,combinator:e.target.value as "AND"|"OR"})}><option value="AND">AND · todas</option><option value="OR">OR · cualquiera</option></select></div>
    {group.conditions.map((item,index)=>"conditions" in item?<div className="rule-tree-nested" key={item.id}><RuleTreeEditor group={item} depth={depth+1} onChange={next=>update(index,next)}/><button type="button" className="comment-button" onClick={()=>onChange({...group,conditions:group.conditions.filter((_,i)=>i!==index)})}>Quitar subgrupo</button></div>:<div className="rule-condition-row" key={item.id}><div><label>Condición</label><select aria-label="Campo de condición" value={item.field} onChange={e=>update(index,{...item,field:e.target.value,operator:["title","titleEnglish"].includes(e.target.value)?"contains":["malScore","malRating","episodesWatched","animeYear","episodeCount","malMembers","malPopularity","malRank","malScoringUsers","averageDurationMinutes"].includes(e.target.value)?"greater_than":"equals"})}><option value="title">Título del anime</option><option value="animeType">Formato (TV, Movie, OVA, etc.)</option><option value="titleEnglish">Título en inglés</option><option value="animeStatus">Estado de emisión</option><option value="contentRating">Clasificación de contenido</option><option value="nsfw">Categoría NSFW de MAL</option><option value="animeYear">Año de estreno</option><option value="animeSeason">Temporada de estreno</option><option value="episodeCount">Cantidad total de episodios</option><option value="genre">Género</option><option value="studio">Estudio</option><option value="source">Obra de origen</option><option value="malRating">Puntaje medio MAL</option><option value="malMembers">Miembros en MAL</option><option value="malPopularity">Ranking de popularidad MAL</option><option value="malRank">Ranking MAL</option><option value="malScoringUsers">Usuarios que puntuaron</option><option value="averageDurationMinutes">Duración promedio por episodio (minutos)</option><option value="malId">ID de MyAnimeList</option><option value="malStatus">Estado en mi lista MAL</option><option value="malScore">Puntaje MAL</option><option value="episodesWatched">Episodios vistos</option><option value="startDate">Fecha de inicio MAL</option><option value="finishDate">Fecha de finalización MAL</option></select><select aria-label="Operador de condición" value={item.operator} onChange={e=>update(index,{...item,operator:e.target.value as RuleOperator})}>{(item.field==="title"?["contains","equals","not_equals","is_present"]:["animeType","animeSeason","genre","studio","source","malStatus","titleEnglish","animeStatus","contentRating","nsfw"].includes(item.field)?["equals","not_equals","contains","is_present"]:item.field==="malRating"||item.field==="malScore"||item.field==="episodesWatched"||item.field==="animeYear"||item.field==="episodeCount"||item.field==="malMembers"||["malPopularity","malRank","malScoringUsers","averageDurationMinutes"].includes(item.field)?["equals","not_equals","greater_than","less_than","is_present"]:item.field==="malStatus"?["equals","not_equals","is_present"]:item.field==="startDate"||item.field==="finishDate"?["equals","not_equals","after","before","is_present"]:["equals","not_equals","greater_than","less_than","is_present"]).map(operator=><option key={operator} value={operator}>{operator==="equals"?"Es igual a":operator==="not_equals"?"No es igual a":operator==="contains"?"Contiene":operator==="greater_than"?"Mayor que":operator==="less_than"?"Menor que":operator==="after"?"Después de":operator==="before"?"Antes de":"Tiene un valor"}</option>)}</select><input type={item.field==="startDate"||item.field==="finishDate"?"date":"text"} value={String(item.value??"")} onChange={e=>update(index,{...item,value:e.target.value})} placeholder={item.operator==="is_present"?"No requiere un valor":item.field==="title"?"Texto del título":item.field==="animeType"?"TV, Movie, OVA, ONA, Special o Music":item.field==="malId"?"Ej. 5114":item.field==="malStatus"?"completed, watching, on_hold, dropped o plan_to_watch":item.field==="malScore"?"Puntaje entre 1 y 10":item.field==="startDate"?"Fecha de inicio":"Cantidad de episodios"}/></div><button type="button" className="comment-button" onClick={()=>onChange({...group,conditions:group.conditions.filter((_,i)=>i!==index)})}>Quitar</button></div>)}
    <div className="rule-tree-actions"><button type="button" className="secondary" onClick={addCondition}>＋ Condición</button><button type="button" className="secondary" onClick={addGroup}>＋ Subgrupo</button></div>
  </div>;
}
function hasRuleCondition(group:RuleGroup):boolean{return group.conditions.some(item=>"conditions" in item?hasRuleCondition(item):item.operator==="is_present"||String(item.value??"").trim().length>0);}

type CriterionSettingsProps={criterion:CriteriaPack["criteria"][number];onChange:(patch:Partial<CriteriaPack["criteria"][number]>)=>void};
function CriterionSettingsEditor({criterion,onChange}:CriterionSettingsProps){
  const defaultRule:RuleGroup={id:"criterion-rule-"+criterion.id,combinator:"AND",conditions:[{id:"criterion-condition-"+criterion.id,field:"title",operator:"contains",value:""}]};
  const rule=criterion.automaticRule??defaultRule;
  return <div className="criteria-settings">
    
    <div className="criteria-setting-field"><label>Tipo de validación</label><select value={criterion.validationMode} onChange={e=>{const mode=e.target.value as CriteriaPack["criteria"][number]["validationMode"];onChange({validationMode:mode,automaticRule:mode==="manual"?null:criterion.automaticRule??defaultRule});}}><option value="manual">Manual</option><option value="automatic">Automática</option><option value="mixed">Mixta</option></select></div>
    {criterion.validationMode!=="automatic"&&<div className="criteria-setting-field"><label>Instrucciones para validar manualmente</label><textarea rows={2} value={criterion.manualInstructions} onChange={e=>onChange({manualInstructions:e.target.value})} placeholder="Qué hay que revisar o confirmar"/></div>}
    {criterion.validationMode!=="manual"&&<div className="criteria-setting-field"><label>Regla automática</label><RuleTreeEditor group={rule} onChange={automaticRule=>onChange({automaticRule})}/><small>Guardá el paquete y asigná uno o más anime para poder comprobar esta regla.</small></div>}
  </div>;
}
export default function App({publicView = false}: {publicView?: boolean}) {
  const slug = publicView ? publicPageSlug() : "";
  const [verifiedOwner,setVerifiedOwner] = useState("");
  const [active,setActive] = useState<Section>("Dashboard");
  const [profiles,setProfiles] = useState<CommandProfile[]>([{id:"general",name:"General",description:"Comandos compartidos"}]);
  const [activeProfileId,setActiveProfileId] = useState("general");
  const [commands,setCommands] = useState<QuickCommand[]>([
    {id:"cmd-dashboard",name:"Inicio",action:"navigate",target:"Dashboard",scope:"global",favorite:true},
    {id:"cmd-challenges",name:"Misiones",action:"navigate",target:"Challenges",scope:"global",favorite:true},
    {id:"cmd-sync",name:"Actualizar MAL (solo lectura)",action:"sync",scope:"global",favorite:true},
    {id:"cmd-backup",name:"Respaldos",action:"backup",scope:"global",favorite:false}
  ]);
  const [quickMenuOpen,setQuickMenuOpen] = useState(false);
  const [showCommandForm,setShowCommandForm] = useState(false);
  const [editingCommandId,setEditingCommandId] = useState<string|null>(null);
  const [commandNameDraft,setCommandNameDraft] = useState("");
  const [commandTextDraft,setCommandTextDraft] = useState("");
  const [commandActionDraft,setCommandActionDraft] = useState<CommandAction>("navigate");
  const [commandTargetDraft,setCommandTargetDraft] = useState<Section>("Challenges");
  const [commandScopeDraft,setCommandScopeDraft] = useState<"global"|"profile">("profile");
  const [newProfileName,setNewProfileName] = useState("");
  const [syncCode,setSyncCode] = useState("");
  const [syncCodeDraft,setSyncCodeDraft] = useState("");
  const [cloudVersion,setCloudVersion] = useState(0);
  const [lastSyncedSnapshot,setLastSyncedSnapshot] = useState("");
  const [cloudStatus,setCloudStatus] = useState("Todavía no configurada.");
  const [publicSlugDraft,setPublicSlugDraft] = useState("vonpeco-challenges");
  const [publicStatus,setPublicStatus] = useState("Todavía no publicada.");
  const [cloudBusy,setCloudBusy] = useState(false);
  const [backupDraft,setBackupDraft]=useState<{name:string;data:Record<string,unknown>}|null>(null);
  const [backupHistory,setBackupHistory]=useState<WorkspaceCheckpoint[]>([]);
  const [backupSelection,setBackupSelection]=useState("");
  const [backupBusy,setBackupBusy]=useState(false);
  const [backupError,setBackupError]=useState("");
  const backupInFlight=useRef(false);
  const cloudSyncInFlight=useRef(false);
  const [cloudConflict,setCloudConflict] = useState<CloudConflict|null>(null);
  const [touchStartX,setTouchStartX] = useState<number|null>(null);
  const [entries,setEntries] = useState<Entry[]>([]);
  const [externalEntries,setExternalEntries] = useState<Entry[]>([]);
  const animeMetadataLookups = useRef(new Set<number>());
  const [malIdEditor,setMalIdEditor] = useState<string|null>(null);
  const [malIdDraft,setMalIdDraft] = useState("");
  const [malIdLoading,setMalIdLoading] = useState(false);
  const [editingMissionId,setEditingMissionId] = useState<string|null>(null);
  const [editMissionTitle,setEditMissionTitle] = useState("");
  const [editMissionDescription,setEditMissionDescription] = useState("");
  const [editMissionCategory,setEditMissionCategory] = useState("");
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [lastSync,setLastSync] = useState("");
  const [allCategories,setAllCategories] = useState<Category[]>([]);
  const [allMissions,setAllMissions] = useState<Mission[]>([]);
  const [favorites,setFavorites] = useState<Favorites>({});
  const [feedPosts,setFeedPosts] = useState<FeedPost[]>([]);
  const [challenges,setChallenges] = useState<Challenge[]>([]);
  const [criteriaPacks,setCriteriaPacks] = useState<CriteriaPack[]>([]);
  const [criteriaDifficultyDraft,setCriteriaDifficultyDraft] = useState<"easy"|"medium"|"hard">(()=>{
    try {
      const previous=localStorage.getItem(criteriaDifficultyKey);
      if(previous==="medium"||previous==="hard")return previous;
    } catch {}
    return "easy";
  });
  const [showCustomCriterionForm,setShowCustomCriterionForm] = useState(false);
  const [customCriterionTitle,setCustomCriterionTitle] = useState("");
  const [customCriterionGroup,setCustomCriterionGroup] = useState("");
  const [customCriterionInstructions,setCustomCriterionInstructions] = useState("");
  const [criteriaFiltersByPack,setCriteriaFiltersByPack] = useState<Record<string,{difficulty:"all"|"easy"|"medium"|"hard";group:string;status:"all"|"not_started"|"in_progress"|"completed"|"pending_validation";search:string}>>({});
  const [criteriaAnimePickerOpen,setCriteriaAnimePickerOpen] = useState<string|null>(null);
  const [criteriaAnimeSearch,setCriteriaAnimeSearch] = useState<Record<string,string>>({});
  const [activeChallengeId,setActiveChallengeId] = useState("awc-2027");
  const [historicalView,setHistoricalView]=useState<string|null>(null);
  const [challengeDetailOpen,setChallengeDetailOpen] = useState(false);
  const [challengeTab,setChallengeTab] = useState<"active"|"archived">("active");
  const [showChallengeForm,setShowChallengeForm] = useState(false);
  const [challengeNameDraft,setChallengeNameDraft] = useState("");
  const [challengeKindDraft,setChallengeKindDraft] = useState<"annual"|"permanent">("annual");
  const [challengeYearDraft,setChallengeYearDraft] = useState("2027");
  const [ruleTemplates,setRuleTemplates] = useState<RuleTemplate[]>([]);
  const [categoryName,setCategoryName] = useState("");
  const [missionTitle,setMissionTitle] = useState("");
  const [missionDescription,setMissionDescription] = useState("");
  const [missionCategory,setMissionCategory] = useState("");
  const [missionObjectivesDraft,setMissionObjectivesDraft] = useState<Array<{id:string;target:string;unit:"anime"|"episodes";mediaType:string}>>([]);
  const [animeSearch,setAnimeSearch] = useState("");
  const [missionSearch,setMissionSearch] = useState("");
  const [missionStatusFilter,setMissionStatusFilter] = useState("all");
  const [missionCategoryFilter,setMissionCategoryFilter] = useState("all");
  const [missionViewMode,setMissionViewMode] = useState<"cards"|"list">("cards");
  const [selectedAnime,setSelectedAnime] = useState<number[]>([]);
  const [notice,setNotice] = useState("");
  const [isOnline,setIsOnline] = useState(typeof navigator==="undefined"?true:navigator.onLine);
  const [showCategoryForm,setShowCategoryForm] = useState(false);
  const [showMissionForm,setShowMissionForm] = useState(false);
  const [ruleEditor,setRuleEditor] = useState<{missionId:string;mode:"automatic"|"manual"|"mixed"}|null>(null);
  const [editingRuleId,setEditingRuleId] = useState<string|null>(null);
  const [ruleNameDraft,setRuleNameDraft] = useState("");
  const [templateChoiceId,setTemplateChoiceId] = useState("");
  const [ruleTemplateLinkId,setRuleTemplateLinkId] = useState<string|null>(null);
  const [templateLinkTouched,setTemplateLinkTouched] = useState(false);
  const [ruleLogicDraft,setRuleLogicDraft] = useState<RuleGroup>({id:crypto.randomUUID(),combinator:"AND",conditions:[{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]});
  const [commentEditor,setCommentEditor] = useState<{missionId:string;ruleId:string}|null>(null);
  const [commentDraft,setCommentDraft] = useState("");
  const [storageReady,setStorageReady] = useState(false);
  const [storageWritable,setStorageWritable] = useState(false);
  const [recoveryRaw,setRecoveryRaw] = useState<string|null>(null);
  const [activityLog,setActivityLog] = useState<ActivityEntry[]>([]);
  const [dateOverrides,setDateOverrides] = useState<Record<string,DateOverride>>({});
  const [dateEditor,setDateEditor] = useState<{missionId:string;animeId:number}|null>(null);
  const [dateDraft,setDateDraft] = useState({start:"",finish:""});
  const [activityTypeFilter,setActivityTypeFilter] = useState("all");
  const [activityMissionFilter,setActivityMissionFilter] = useState("all");
  const [activityFrom,setActivityFrom] = useState("");
  const [activityTo,setActivityTo] = useState("");
  const categories = useMemo(() => allCategories.filter(item => item.challengeId === activeChallengeId), [allCategories, activeChallengeId]);
  const missions = useMemo(() => allMissions.filter(item => item.challengeId === activeChallengeId), [allMissions, activeChallengeId]);
  const activeChallenge = challenges.find(item => item.id === activeChallengeId);
  const archivedChallenges = challenges.filter(item => item.status !== "active");
  const activeChallenges = challenges.filter(item => item.status === "active");
  function addActivity(type:ActivityEntry["type"],title:string,detail:string,extra:Partial<ActivityEntry>={}) { setActivityLog(old=>[{id:crypto.randomUUID(),challengeId:extra.challengeId??activeChallengeId,type,kind:type,title,detail,at:new Date().toISOString(),...extra},...old].slice(0,1000)); }

  useEffect(() => {
    let savedRaw:string|null=null;
    let existingRecovery:string|null=null;
    try {
      existingRecovery=localStorage.getItem(storageKey+".recovery");
      if(existingRecovery!==null)setRecoveryRaw(existingRecovery);
      savedRaw=localStorage.getItem(storageKey);
      if(savedRaw){
        const parsed=JSON.parse(savedRaw) as { favorites?: Favorites; feedPosts?: FeedPost[]; categories?: Category[]; missions?: Mission[]; challenges?: any[]; activeChallengeId?: string; criteriaPacks?: CriteriaPack[]; externalEntries?: Entry[]; cachedEntries?: Entry[]; ruleTemplates?: RuleTemplate[]; activityLog?: ActivityEntry[]; dateOverrides?: Record<string,DateOverride>; profiles?:CommandProfile[]; activeProfileId?:string; commands?:QuickCommand[]; syncCode?:string; cloudVersion?:number; lastSyncedSnapshot?:string };
        const validation=validateStoredWorkspace(parsed,{
          isCategory,isMission,isEntry,isRuleTemplate,isActivityEntry,isDateOverride,
          isCommandProfile,isQuickCommand,isCriteriaPack,sections
        });
        if(!validation.ok)throw new Error(validation.error);
        if(!Array.isArray(parsed.challenges)||parsed.challenges.length===0)preserveRecoveryCopy(localStorage,storageKey,savedRaw);
        const migrated = migrateWorkspaceChallenges(parsed);
        setChallenges(migrated.challenges);
        setActiveChallengeId(migrated.activeChallengeId);
        setAllCategories(migrated.categories.map((category:any,index:number)=>({...category,kind:category.kind==="official"?"official":"custom",order:typeof category.order==="number"?category.order:index})));
        setAllMissions(migrated.missions);
        setExternalEntries(parsed.externalEntries ?? []);
        setEntries(parsed.cachedEntries ?? []);
        setRuleTemplates(parsed.ruleTemplates ?? []);
        setFavorites(parsed.favorites??{});
        setFeedPosts(Array.isArray(parsed.feedPosts)?parsed.feedPosts:[]);
        setCriteriaPacks(Array.isArray(parsed.criteriaPacks)?parsed.criteriaPacks:[]);
        setActivityLog(migrated.activityLog);
        setDateOverrides(isRecord(parsed.dateOverrides)?parsed.dateOverrides as Record<string,DateOverride>:{});
        if(Array.isArray(parsed.profiles)&&parsed.profiles.length)setProfiles(parsed.profiles);
        if(typeof parsed.activeProfileId==="string")setActiveProfileId(parsed.activeProfileId);
        if(Array.isArray(parsed.commands))setCommands(parsed.commands.map((command:any)=>command.id==="cmd-sync"&&command.name==="Sincronizar MAL"?{...command,name:"Actualizar MAL (solo lectura)"}:command));
        if(typeof parsed.syncCode==="string"){setSyncCode(parsed.syncCode);setSyncCodeDraft(parsed.syncCode);}
        if(typeof parsed.cloudVersion==="number")setCloudVersion(parsed.cloudVersion);
        if(typeof parsed.lastSyncedSnapshot==="string")setLastSyncedSnapshot(parsed.lastSyncedSnapshot);
      }
      if(!savedRaw){const migrated=migrateWorkspaceChallenges({});setChallenges(migrated.challenges);setActiveChallengeId(migrated.activeChallengeId);}
      setStorageWritable(true);
    } catch(e) {
      if(savedRaw!==null)preserveRecoveryCopy(localStorage,storageKey,savedRaw);
      if(existingRecovery!==null)setRecoveryRaw(existingRecovery);
      else if(savedRaw!==null)setRecoveryRaw(savedRaw);
      setStorageWritable(false);
      setNotice(savedRaw!==null
        ?"Los datos locales no superaron la validación. No se sobrescribieron; se conservó una copia de recuperación cuando fue posible."
        :"No se pudo acceder al almacenamiento local. Para proteger tus datos, el guardado automático quedó pausado.");
    } finally {
      setStorageReady(true);
    }
  }, []);
  useEffect(() => {
    if(!storageReady||!storageWritable)return;
    try {
      localStorage.setItem(storageKey,JSON.stringify({categories:allCategories,missions:allMissions,challenges,activeChallengeId,criteriaPacks,favorites,feedPosts,externalEntries,cachedEntries:entries,ruleTemplates,activityLog,dateOverrides,profiles,activeProfileId,commands,syncCode,cloudVersion,lastSyncedSnapshot}));
    } catch {
      setNotice("No se pudieron guardar los cambios en este navegador.");
    }
  },[allCategories,allMissions,challenges,activeChallengeId,criteriaPacks,favorites,feedPosts,externalEntries,entries,ruleTemplates,activityLog,dateOverrides,profiles,activeProfileId,commands,syncCode,cloudVersion,lastSyncedSnapshot,storageReady,storageWritable]);

  async function loadAnime() {
    setLoading(true); setError("");
    try {
      const all: Entry[] = [];
      let offset = 0;
      while (true) {
        const response = await fetch(workerUrl + "/api/animelist?user=VonPeco&offset=" + offset);
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || ("Error HTTP " + response.status));
        const batch: Entry[] = Array.isArray(data.data) ? data.data : [];
        all.push(...batch);
        if (!data.paging?.next || batch.length === 0) break;
        offset += batch.length;
      }
      setEntries(all);
      setDateOverrides(old=>{const next={...old};for(const entry of all){const id=String(entry.node?.id??"");if(!id)continue;next[id]={...next[id],startDateOriginal:next[id]?.startDateOriginal??entry.list_status?.start_date??null,finishDateOriginal:next[id]?.finishDateOriginal??entry.list_status?.finish_date??null};}return next;});
      const availableEntries=[...all,...externalEntries];
      setAllMissions(old=>old.map(m=>({
        ...m,
        validationResults:m.requirements.map(rule=>{
          const previous=m.validationResults?.find(v=>v.ruleId===rule.id);
          if(rule.mode==="automatic") return evaluateAutomaticRule(rule,m.assignedAnimeIds,availableEntries);
          if(rule.mode==="mixed") return evaluateMixedRule(rule,m.assignedAnimeIds,previous,availableEntries);
          return previous??{ruleId:rule.id,status:"pending" as const,message:"Requiere confirmación manual"};
        })
      })));
      setLastSync(new Date().toLocaleString("es-AR"));
    } catch (e) { setError(e instanceof Error ? e.message : "No se pudo conectar con MAL."); }
    finally { setLoading(false); }
  }
  useEffect(() => { const online=()=>setIsOnline(true);const offline=()=>setIsOnline(false);window.addEventListener("online",online);window.addEventListener("offline",offline);return ()=>{window.removeEventListener("online",online);window.removeEventListener("offline",offline);}; }, []);
  useEffect(() => { if (storageReady) void loadAnime(); }, [storageReady]);
  useEffect(()=>{
    try { localStorage.setItem(criteriaDifficultyKey,criteriaDifficultyDraft); } catch {}
  },[criteriaDifficultyDraft]);
  useEffect(() => {
    if (!storageReady) return;
    const knownIds = new Set([...entries, ...externalEntries].map(entry => entry.node?.id).filter((id): id is number => typeof id === "number" && Number.isInteger(id)));
    const missingIds = [...new Set(criteriaPacks.flatMap(pack => pack.criteria.flatMap(criterion => [...criterion.assignedAnimeIds,...(criterion.candidateAnimeIds??[])])))]
      .filter(id => !knownIds.has(id) && !animeMetadataLookups.current.has(id));
    if (!missingIds.length) return;
    missingIds.forEach(id => animeMetadataLookups.current.add(id));
    void Promise.all(missingIds.map(async id => {
      try {
        const response = await fetch(workerUrl + "/api/anime/" + id);
        const data = await response.json();
        if (!response.ok || !data?.id || !data?.title) return null;
        return { node: { id: data.id, title: data.title, main_picture: data.main_picture } } as Entry;
      } catch {
        return null;
      }
    })).then(results => {
      const resolved = results.filter((entry): entry is Entry => entry !== null);
      if (resolved.length) setExternalEntries(old => {
        const existingIds = new Set(old.map(entry => entry.node?.id));
        return [...old, ...resolved.filter(entry => !existingIds.has(entry.node?.id))];
      });
    }).finally(() => {
      missingIds.forEach(id => animeMetadataLookups.current.delete(id));
    });
  }, [storageReady, criteriaPacks, entries, externalEntries]);
  // Keep the current sync callback without making network activity a sync trigger.
  const runCloudSyncRef=useRef<(onlyChanged?:boolean)=>Promise<void>>(async()=>{});
  useEffect(()=>{
    runCloudSyncRef.current=async(onlyChanged=false)=>{
      if(publicView||!storageReady||!storageWritable||!syncCode||!isOnline||loading||cloudConflict||document.visibilityState!=="visible"||cloudSyncInFlight.current||backupInFlight.current)return;
      if(onlyChanged){
        const payload=workspacePayload();
        try {
          const snapshot=await hashWorkspaceSnapshot(JSON.stringify(payload));
          if(snapshot===lastSyncedSnapshot||!workspaceMatches(payload))return;
        } catch {
          // The normal sync path will report hashing failures.
        }
        if(document.visibilityState!=="visible"||cloudSyncInFlight.current||backupInFlight.current)return;
      }
      await syncCloud();
    };
  });

  // Refresh on startup/reconnect, return to the tab, and every five minutes.
  // The callback itself blocks conflicts. Resolving a conflict must not
  // restart the refresh effect or immediately replace the successful status.
  // Failed requests do not schedule immediate network retries.
  useEffect(()=>{
    if(publicView||!storageReady||!storageWritable||!syncCode||!isOnline||loading)return;
    const refresh=()=>{if(document.visibilityState==="visible")void runCloudSyncRef.current();};
    refresh();
    const interval=window.setInterval(refresh,300_000);
    document.addEventListener("visibilitychange",refresh);
    return ()=>{
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange",refresh);
    };
  },[publicView,storageReady,storageWritable,syncCode,isOnline,loading]);

  // Debounce actual workspace changes. Never depend on cloudBusy: toggling it
  // after every GET used to restart this effect indefinitely.
  useEffect(() => {
    if(publicView||!storageReady||!storageWritable||!syncCode||!isOnline||loading||cloudVersion<=0||cloudConflict)return;
    let timer:number;
    const save=()=>{
      if(document.visibilityState!=="visible")return;
      // Keep an edit pending if another sync or backup is already in progress.
      if(cloudSyncInFlight.current||backupInFlight.current){
        timer=window.setTimeout(save,1500);
        return;
      }
      void runCloudSyncRef.current(true);
    };
    timer=window.setTimeout(save,1500);
    return ()=>window.clearTimeout(timer);
  },[publicView,storageReady,storageWritable,syncCode,isOnline,loading,cloudVersion,cloudConflict,allCategories,allMissions,challenges,activeChallengeId,criteriaPacks,favorites,feedPosts,externalEntries,entries,ruleTemplates,activityLog,dateOverrides,profiles,activeProfileId,commands]);
  const stats = useMemo(() => {
    const states = entries.map(x => x.list_status?.status);
    return { total:entries.length, completed:states.filter(x=>x==="completed").length, watching:states.filter(x=>x==="watching").length, onHold:states.filter(x=>x==="on_hold").length, dropped:states.filter(x=>x==="dropped").length, planned:states.filter(x=>x==="plan_to_watch").length };
  },[entries]);
  const challengeActivityLog = useMemo(() => activityLog.filter(item => item.challengeId === activeChallengeId), [activityLog, activeChallengeId]);
  const challengeStats = useMemo(() => calculateChallengeStats(missions,challengeActivityLog,{type:activityTypeFilter,missionId:activityMissionFilter,from:activityFrom,to:activityTo,availableEntries:[...entries,...externalEntries],dateData:dateOverrides}),[missions,challengeActivityLog,activityTypeFilter,activityMissionFilter,activityFrom,activityTo,entries,externalEntries,dateOverrides]);
  function animeByIdSafe(id:number) { return [...entries,...externalEntries].find(e=>e.node?.id===id)?.node?.title; }
  async function toggleOfficialCriterion(criterionId:number) {
    const level=NINETIES_DIFFICULTIES.find(item=>item.id===criteriaDifficultyDraft)!;
    const title="90's Decade — "+level.label;
    const source=NINETIES_CRITERIA.find(item=>item.id===criterionId);
    if(!source)return;
    const existing=criteriaPacks.find(pack=>pack.challengeId===activeChallengeId&&pack.title===title);
    const removing=existing?.criteria.some(item=>item.id==="90s-"+criterionId)??false;
    if(removing&&
       !await beforeDeletion("Antes de quitar una consigna de "+level.label))return;
    setCriteriaPacks(old=>{
      const existing=old.find(item=>item.challengeId===activeChallengeId&&item.title===title);
      const current=existing?.criteria??[];
      const id="90s-"+criterionId;
      const selected=current.some(item=>item.id===id);
      if(selected!==removing)return old;
      if(!selected&&current.length>=level.target){setNotice("Esta dificultad permite elegir hasta "+level.target+" consignas.");return old;}
      const criteria=selected?current.filter(item=>item.id!==id):[...current,{id,order:criterionId-1,sourceText:source.title,title:source.title,group:source.group,difficulty:[criteriaDifficultyDraft],validationMode:"manual" as const,automaticRule:null,manualInstructions:source.detail??"",status:"not_started" as const,validationResult:null,assignedAnimeIds:[],notes:"",evidenceIds:[]}];
      const pack={id:existing?.id??"90s-"+criteriaDifficultyDraft,challengeId:activeChallengeId,title,source:"official_90s_catalog",originalText:criteria.map(item=>item.title+(item.manualInstructions?"\\n"+item.manualInstructions:"")).join("\\n"),criteria,createdAt:existing?.createdAt??new Date().toISOString(),updatedAt:new Date().toISOString()};
      return existing?old.map(item=>item.id===existing.id?pack:item):[...old,pack];
    });
  }
  async function importHistoricalAwc(file:File) {
    try {
      const parsed=parseHistoricalAwcBbcode(await file.text());
      const {year,criteria,anime:imported}=parsed;
      const id="awc-"+year;
      if(challenges.some(c=>c.id===id||c.kind==="annual"&&c.year===year))throw Error("Ya existe un desafío de ese año. No se modificó nada.");
      if(!window.confirm("Agregar AWC "+year+" con "+criteria.length+" consignas completadas en "+parsed.groups.length+" grupos, sin reemplazar otros desafíos?"))return;
      const now=new Date().toISOString();
      const record:Challenge={id,name:"Anime Watching Challenge "+year,kind:"annual",year,status:"completed",description:(parsed.level?"Level "+parsed.level+" · ":"")+criteria.length+" consignas completadas",startDate:parsed.startDate,endDate:parsed.endDate,createdAt:now,updatedAt:now,originalRulesText:parsed.originalText};
      const pack:CriteriaPack={id:id+"-historical",challengeId:id,title:"AWC "+year+" — Completed",source:"historical_bbcode",originalText:parsed.originalText,criteria,createdAt:now,updatedAt:now};
      setChallenges(old=>old.some(c=>c.id===id)?old:[...old,record]);
      setCriteriaPacks(old=>old.some(p=>p.id===pack.id)?old:[...old,pack]);
      setExternalEntries(old=>[...old,...imported.filter(e=>!old.some(o=>o.node?.id===e.node?.id)&&!entries.some(o=>o.node?.id===e.node?.id))]);
      setChallengeDetailOpen(false);
      setHistoricalView(id);
      setChallengeTab("archived");
      setNotice("AWC "+year+" importado: "+criteria.length+" consignas completadas. No se modificó MAL.");
    }catch(e){setNotice(e instanceof Error?e.message:"No se pudo importar el BBCode.");}
  }
  function importCompletedNinetiesEasy() {
    const title="90's Decade — Easy";
    const imported=[
      {criterionId:1,animeId:633},{criterionId:2,animeId:160},
      {criterionId:3,animeId:43},{criterionId:4,animeId:164},
      {criterionId:5,animeId:404},{criterionId:6,animeId:207},
      {criterionId:32,animeId:666},{criterionId:33,animeId:33},
      {criterionId:34,animeId:1674},{criterionId:37,animeId:81},
      {criterionId:38,animeId:975},{criterionId:46,animeId:1777},
      {criterionId:47,animeId:320},{criterionId:48,animeId:155},
      {criterionId:50,animeId:201}
    ];
    const existing=criteriaPacks.find(pack=>pack.challengeId===activeChallengeId&&pack.title===title);
    const importedIds=new Set(imported.map(item=>"90s-"+item.criterionId));
    const otherAssignments=criteriaPacks.filter(pack=>pack.challengeId===activeChallengeId).flatMap(pack=>pack.criteria.filter(criterion=>!(pack.id===existing?.id&&importedIds.has(criterion.id))).flatMap(criterion=>criterion.assignedAnimeIds));
    const conflicts=imported.filter(item=>otherAssignments.includes(item.animeId));
    if(conflicts.length){
      setNotice("No se pudo importar: hay anime de Easy ya asignados en otra consigna (MAL ID "+conflicts.map(item=>item.animeId).join(", ")+").");
      return;
    }
    const previous=existing?.criteria??[];
    const criteria=[
      ...imported.map((item,index)=>{
        const source=NINETIES_CRITERIA.find(criterion=>criterion.id===item.criterionId)!;
        const oldCriterion=previous.find(criterion=>criterion.id==="90s-"+item.criterionId);
        return {
          id:"90s-"+item.criterionId,order:index,sourceText:source.title,title:source.title,group:source.group,
          difficulty:["easy" as const],validationMode:"manual" as const,automaticRule:null,
          manualInstructions:source.detail??"",status:"completed" as const,validationResult:null,
          assignedAnimeIds:[item.animeId],
          candidateAnimeIds:normalizeCandidateAnimeIds(oldCriterion?.candidateAnimeIds,[item.animeId]),
          notes:oldCriterion?.notes||"Completada antes de cargar el progreso en la aplicación.",
          evidenceIds:oldCriterion?.evidenceIds??[]
        };
      }),
      ...previous.filter(criterion=>!importedIds.has(criterion.id))
    ];
    const pack={id:existing?.id??"90s-easy",challengeId:activeChallengeId,title,source:"official_90s_catalog",
      originalText:imported.map(item=>NINETIES_CRITERIA.find(criterion=>criterion.id===item.criterionId)!.title).join("\\n"),
      criteria,createdAt:existing?.createdAt??new Date().toISOString(),updatedAt:new Date().toISOString()};
    setCriteriaPacks(old=>existing?old.map(packItem=>packItem.id===existing.id?pack:packItem):[...old,pack]);
    setCriteriaDifficultyDraft("easy");
    setNotice("Easy importado: 15 consignas completadas y 15 anime asignados. Tu Anime List de MAL no fue modificada.");
  }
  function addCustomCriterion() {
    const title=customCriterionTitle.trim();if(!title){setNotice("Escribí el título de la consigna.");return;}
    const level=NINETIES_DIFFICULTIES.find(item=>item.id===criteriaDifficultyDraft)!;
    const packTitle="90's Decade — "+level.label,existing=criteriaPacks.find(item=>item.challengeId===activeChallengeId&&item.title===packTitle),now=new Date().toISOString();
    const criterion:CriteriaPack["criteria"][number]={id:"custom-"+crypto.randomUUID(),order:existing?.criteria.length??0,sourceText:title,title,group:customCriterionGroup.trim()||"Personalizada",difficulty:[criteriaDifficultyDraft],validationMode:"manual",automaticRule:null,manualInstructions:customCriterionInstructions.trim(),status:"not_started",validationResult:null,assignedAnimeIds:[],notes:"",evidenceIds:[]};
    const pack:CriteriaPack={id:existing?.id??"90s-"+criteriaDifficultyDraft,challengeId:activeChallengeId,title:packTitle,source:existing?.source??"custom",originalText:existing?.originalText??"",criteria:[...(existing?.criteria??[]),criterion],createdAt:existing?.createdAt??now,updatedAt:now};
    setCriteriaPacks(old=>existing?old.map(item=>item.id===existing.id?pack:item):[...old,pack]);setCustomCriterionTitle("");setCustomCriterionGroup("");setCustomCriterionInstructions("");setShowCustomCriterionForm(false);setNotice("Consigna personalizada agregada. Ahora podés asignarle anime desde tu lista MAL.");
  }
  function moveSavedCriterion(packId:string,criterionId:string,direction:-1|1) {
    setCriteriaPacks(old=>old.map(pack=>{if(pack.id!==packId)return pack;const active=pack.criteria.map((item,index)=>({item,index})).filter(entry=>!entry.item.retired);const position=active.findIndex(entry=>entry.item.id===criterionId),target=position+direction;if(position<0||target<0||target>=active.length)return pack;const next=[...pack.criteria],from=active[position].index,to=active[target].index;[next[from],next[to]]=[next[to],next[from]];return {...pack,criteria:next.map((item,index)=>({...item,order:index})),updatedAt:new Date().toISOString()};}));
  }
  function retireSavedCriterion(packId:string,criterionId:string) {
    const criterion=criteriaPacks.find(pack=>pack.id===packId)?.criteria.find(item=>item.id===criterionId);if(!criterion)return;
    if(!window.confirm("Retirar esta consigna de la lista activa? Se conservarán anime, estado, notas y validación para poder restaurarla después."))return;
    updateSavedCriterion(packId,criterionId,{retired:true});setNotice("Consigna retirada. Sus datos quedaron guardados en el historial.");
  }
  function setCriterionAnimeIdsManually(packId:string,criterionId:string,value:string) {
    const pack=criteriaPacks.find(item=>item.id===packId);
    if(!pack)return;
    const ids=[...new Set(value.split(/[,\\s]+/).map(item=>Number(item.trim())).filter(id=>Number.isInteger(id)&&id>0))];
    const duplicates=ids.filter(id=>criteriaPacks.some(otherPack=>otherPack.challengeId===pack.challengeId&&otherPack.criteria.some(other=>!(otherPack.id===packId&&other.id===criterionId)&&other.assignedAnimeIds.includes(id))));
    if(duplicates.length){setNotice("Uno o más anime ya están asignados a otra consigna de este challenge: "+duplicates.join(", "));return;}
    updateSavedCriterion(packId,criterionId,{assignedAnimeIds:ids});
  }
  function toggleCriterionAnime(packId:string,criterionId:string,animeId:number) {
    const pack=criteriaPacks.find(item=>item.id===packId);
    const criterion=pack?.criteria.find(item=>item.id===criterionId);
    if(!pack||!criterion)return;
    const assigned=criterion.assignedAnimeIds.includes(animeId);
    if(!assigned){const usedElsewhere=criteriaPacks.some(otherPack=>otherPack.challengeId===pack.challengeId&&otherPack.criteria.some(otherCriterion=>!(otherPack.id===packId&&otherCriterion.id===criterionId)&&otherCriterion.assignedAnimeIds.includes(animeId)));if(usedElsewhere){setNotice("Este anime ya está asignado a otra consigna del challenge. No se puede repetir entre dificultades.");return;}}
    updateSavedCriterion(packId,criterionId,{assignedAnimeIds:assigned?criterion.assignedAnimeIds.filter(id=>id!==animeId):[...criterion.assignedAnimeIds,animeId]});
  }
  function addCriterionCandidate(packId:string,criterionId:string,animeId:number) {
    const criterion=criteriaPacks.find(pack=>pack.id===packId)?.criteria.find(item=>item.id===criterionId);
    if(!criterion||!Number.isSafeInteger(animeId)||animeId<=0)return;
    if(criterion.assignedAnimeIds.includes(animeId)){
      setNotice("Este anime ya está asignado a la consigna.");
      return;
    }
    updateSavedCriterion(packId,criterionId,{candidateAnimeIds:[...new Set([...(criterion.candidateAnimeIds??[]),animeId])]});
  }
  function criteriaAnimeOptions(query:string) {
    const normalized=query.trim().toLowerCase();
    return [...entries,...externalEntries.filter(external=>!entries.some(entry=>entry.node?.id===external.node?.id))]
      .filter(entry=>entry.node&&(!normalized||entry.node.title.toLowerCase().includes(normalized)||String(entry.node.id).includes(normalized)))
      .slice(0,16);
  }
  const titles:Record<Section,string> = {"Favorites by Year":"Favorites by Year",Stacks:"Tus listas personalizadas",Seasonal:"Planificador de temporadas",Schedule:"Calendario semanal de emisiones","Ask Peco":"Ask Peco","Anime Feed":"Anime Feed",Dashboard:"Tu challenge, a tu manera.",Config:"Configuración",Challenges:"Tus misiones",Stats:"Estadísticas",Import:"Importar y sincronizar",Settings:"Preferencias"};
  const filteredAnime = [...entries,...externalEntries.filter(external=>!entries.some(entry=>entry.node?.id===external.node?.id))].filter(e => (e.node?.title ?? "").toLowerCase().includes(animeSearch.toLowerCase()) || String(e.node?.id ?? "").includes(animeSearch)).slice(0,30);
  const filteredMissionIds=new Set(missions.filter(m=>{
    const query=missionSearch.trim().toLowerCase();
    const complete=m.requirements.length>0&&m.requirements.every(rule=>m.validationResults?.find(result=>result.ruleId===rule.id)?.status==="passed");
    const status=complete?"completed":m.assignedAnimeIds.length?"in_progress":"unassigned";
    const matchesStatus=missionStatusFilter==="all"||missionStatusFilter===status;
    const matchesCategory=missionCategoryFilter==="all"||m.categoryId===missionCategoryFilter;
    const matchesText=!query||m.title.toLowerCase().includes(query)||m.description.toLowerCase().includes(query)||m.assignedAnimeIds.some(id=>String(id).includes(query)||(animeByIdSafe(id)??"").toLowerCase().includes(query));
    return matchesStatus&&matchesCategory&&matchesText;
  }).map(m=>m.id));
  function isMissionComplete(mission:Mission) {
    if(mission.objectives?.length)return calculateMissionProgress(mission,[...entries,...externalEntries],dateOverrides).completed;
    return mission.requirements.length>0&&mission.requirements.every(rule=>mission.validationResults?.find(result=>result.ruleId===rule.id)?.status==="passed");
  }
  async function deleteCriteriaPack(packId:string) {
    const pack=criteriaPacks.find(item=>item.id===packId);
    if(!pack)return;
    if(!window.confirm("Eliminar el paquete \""+pack.title+"\" y todas sus consignas, asignaciones y progreso guardado? Se guardará una copia en Historial de respaldos."))return;
    if(!await beforeDeletion("Antes de eliminar "+pack.title))return;
    setCriteriaPacks(old=>old.filter(item=>item.id!==packId));
    setCriteriaFiltersByPack(old=>{const next={...old};delete next[packId];return next;});
    addActivity("challenge","Paquete de consignas eliminado",pack.title+" · "+pack.criteria.length+" consignas",{challengeId:pack.challengeId});
    setNotice("Paquete eliminado.");
  }
  function updateSavedCriterion(packId:string,criterionId:string,patch:Partial<CriteriaPack["criteria"][number]>) {
    setCriteriaPacks(old=>old.map(pack=>pack.id!==packId?pack:{...pack,updatedAt:new Date().toISOString(),criteria:pack.criteria.map(item=>item.id===criterionId?{
      ...item,...patch,
      ...(patch.assignedAnimeIds&&item.candidateAnimeIds
        ?{candidateAnimeIds:normalizeCandidateAnimeIds(patch.candidateAnimeIds??item.candidateAnimeIds,patch.assignedAnimeIds)}
        :{})
    }:item)}));
  }
  function confirmManualCriterion(packId:string,criterionId:string) {
    const pack=criteriaPacks.find(item=>item.id===packId);
    const criterion=pack?.criteria.find(item=>item.id===criterionId);
    if(!criterion||criterion.validationMode==="automatic")return;
    const confirmed=criterion.validationResult?.manualConfirmed??false;
    const next= !confirmed;
    const result:ValidationResult={ruleId:criterion.id,status:next?"passed":"pending",manualConfirmed:next,message:next?"Validación manual confirmada por el usuario.":"Validación manual reabierta por el usuario.",checkedAt:new Date().toISOString()};
    updateSavedCriterion(packId,criterionId,{validationResult:result,status:next?"completed":"pending_validation"});
    setNotice(next?"Consigna marcada como validada manualmente.":"Se reabrió la validación manual.");
  }
  function evaluateSavedCriterion(packId:string,criterionId:string,manualConfirmed?:boolean) {
    const pack=criteriaPacks.find(item=>item.id===packId);
    const criterion=pack?.criteria.find(item=>item.id===criterionId);
    if(!criterion||criterion.validationMode==="manual")return;
    if(!criterion.automaticRule){setNotice("Configurá una regla automática antes de comprobar esta consigna.");return;}
    const rule:ValidationRule={id:criterion.id,name:criterion.title,mode:criterion.validationMode,logic:criterion.automaticRule};
    const previous=criterion.validationResult??{ruleId:criterion.id,status:"pending" as const};
    const result=criterion.validationMode==="mixed"
      ?evaluateMixedRuleCore(rule,criterion.assignedAnimeIds,{...previous,manualConfirmed:manualConfirmed??previous?.manualConfirmed??false},[...entries,...externalEntries],dateOverrides)
      :evaluateAutomaticRuleCore(rule,criterion.assignedAnimeIds,[...entries,...externalEntries],dateOverrides);
    updateSavedCriterion(packId,criterionId,{validationResult:result,status:result.status==="passed"?"completed":"pending_validation"});
    setNotice(result.status==="passed"?"Consigna comprobada y cumplida.":result.status==="failed"?"La consigna no se cumple con los anime asignados.":result.message??"La comprobación quedó pendiente.");
  }
  function createChallenge() {
    try {
      const name = challengeNameDraft.trim();
      if (challenges.some(item => item.name.toLowerCase() === name.toLowerCase())) { setNotice("Ya existe un desafío con ese nombre."); return; }
      const challenge = createChallengeRecord({ name, kind: challengeKindDraft, year: challengeYearDraft });
      setChallenges(old => [...old, challenge]);selectChallenge(challenge.id);
      setChallengeNameDraft("");setShowChallengeForm(false);addActivity("challenge","Desafío creado",challenge.name,{challengeId:challenge.id});setNotice("Desafío creado. Sus categorías y misiones empiezan vacías.");
    } catch (error) { setNotice(error instanceof Error ? error.message : "No se pudo crear el desafío."); }
  }
  function renameChallenge(id:string) {
    const challenge=challenges.find(c=>c.id===id);if(!challenge)return;
    const name=window.prompt("Nuevo nombre del desafío",challenge.name)?.trim();
    if(!name||name===challenge.name)return;
    setChallenges(old=>old.map(c=>c.id===id?{...c,name,updatedAt:new Date().toISOString()}:c));
    setNotice("Nombre actualizado. Publicá nuevamente para actualizar la página pública.");
  }
  function moveChallenge(id:string,direction:-1|1) {
    setChallenges(current=>{
      const index=current.findIndex(challenge=>challenge.id===id);
      const target=index+direction;
      if(index<0||target<0||target>=current.length)return current;
      const reordered=[...current];
      [reordered[index],reordered[target]]=[reordered[target],reordered[index]];
      return reordered;
    });
  }
  function selectChallenge(id:string) { setActiveChallengeId(id);setChallengeDetailOpen(true);setChallengeTab("active");setMissionSearch("");setMissionCategoryFilter("all");setMissionStatusFilter("all");setActivityMissionFilter("all");setShowMissionForm(false);setShowCategoryForm(false);setEditingMissionId(null);setRuleEditor(null);setCommentEditor(null);setDateEditor(null);setMalIdEditor(null); }
  function archiveCurrentChallenge(id:string) {
    const remaining=challenges.filter(item=>item.id!==id&&item.status==="active");
    if(!remaining.length){setNotice("Necesitás conservar al menos un desafío activo.");return;}
    const challenge=challenges.find(item=>item.id===id);if(!challenge)return;
    if(!window.confirm("Archivar «"+challenge.name+"»? Sus misiones, asignaciones y resultados quedarán conservados y en solo lectura."))return;
    setChallenges(old=>archiveChallenge(old,id,criteriaPacks.some(p=>p.challengeId===id&&p.source==="historical_bbcode")?"completed":"archived"));
    if(activeChallengeId===id)selectChallenge(remaining[0].id);
    addActivity("challenge","Desafío archivado",challenge.name,{challengeId:id});setNotice("Desafío archivado. Sus datos siguen disponibles en el historial.");
  }
  function unarchiveChallenge(id:string) {
    const challenge=challenges.find(item=>item.id===id);if(!challenge)return;
    setChallenges(old=>restoreChallenge(old,id));selectChallenge(id);
    addActivity("challenge","Desafío restaurado",challenge.name,{challengeId:id});setNotice("Desafío restaurado. Ya podés continuar editándolo.");
  }
  function addCategory() {
    const name = categoryName.trim();
    if (!name || categories.some(c=>c.name.toLowerCase()===name.toLowerCase())) return;
    setAllCategories(old=>[...old,{id:crypto.randomUUID(),challengeId:activeChallengeId,name,kind:"custom",order:categories.length}]); addActivity("category","Categoría creada",name); setCategoryName(""); setShowCategoryForm(false); setNotice("Categoría personalizada creada.");
  }
  function renameCategory(categoryId:string) {
    const category=categories.find(item=>item.id===categoryId);
    if(!category||category.kind==="official")return;
    const name=window.prompt("Nuevo nombre para la categoría",category.name)?.trim();
    if(!name||name.toLowerCase()===category.name.toLowerCase())return;
    if(categories.some(item=>item.id!==categoryId&&item.name.toLowerCase()===name.toLowerCase())){setNotice("Ya existe una categoría con ese nombre.");return;}
    setAllCategories(old=>old.map(item=>item.id===categoryId?{...item,name}:item));
    addActivity("category","Categoría renombrada",category.name+" → "+name,{categoryId});
    setNotice("Categoría actualizada.");
  }
  function startEditMission(mission:Mission) {
    setEditingMissionId(mission.id);setEditMissionTitle(mission.title);setEditMissionDescription(mission.description);setEditMissionCategory(mission.categoryId);
  }
  function saveMissionEdit() {
    if (!editingMissionId || !editMissionTitle.trim() || !editMissionCategory) return;
    setAllMissions(old=>old.map(m=>m.id===editingMissionId?{...m,title:editMissionTitle.trim(),description:editMissionDescription.trim(),categoryId:editMissionCategory,updatedAt:new Date().toISOString()}:m));
    addActivity("mission","Misión editada",editMissionTitle.trim(),{missionId:editingMissionId});
    setEditingMissionId(null);setNotice("Misión actualizada.");
  }
  function restoreOfficialMission(missionId:string) {
    const mission=missions.find(item=>item.id===missionId);
    if(!mission?.isOfficial||!mission.officialSnapshot)return;
    if(!window.confirm("Restaurar esta misión a su versión oficial original? Se reemplazarán el título, la descripción, la categoría y los requisitos oficiales. Las asignaciones y el historial se conservarán."))return;
    const snapshot=mission.officialSnapshot;
    setAllMissions(old=>old.map(item=>item.id===missionId?{...item,title:snapshot.title,description:snapshot.description,categoryId:snapshot.categoryId,requirements:JSON.parse(JSON.stringify(snapshot.requirements)),validationResults:[],updatedAt:new Date().toISOString()}:item));
    addActivity("official","Misión oficial restaurada",mission.title,{missionId});
    setNotice("Misión restaurada a su versión oficial. Se conservaron tus asignaciones.");
  }
  function addMission() {
    if (!missionTitle.trim() || !missionCategory) return;
    if(missionObjectivesDraft.some(item=>!Number.isInteger(Number(item.target))||Number(item.target)<1)){setNotice("Cada objetivo acumulativo necesita una cantidad entera mayor que cero.");return;}
    const targetMission={id:"new-mission",categoryId:missionCategory};
    const blockedReuse=selectedAnime.map(animeId=>checkAnimeReuse({animeId,targetMission,missions,policy:activeChallenge?.reusePolicy})).find(result=>!result.allowed);
    if(blockedReuse){setNotice(blockedReuse.reason);return;}
    const usedByAnime=selectedAnime.map(animeId=>({animeId,missions:missions.filter(m=>m.assignedAnimeIds.includes(animeId))})).filter(x=>x.missions.length>0);
    if(usedByAnime.length&&!window.confirm("Algunos anime ya están asignados a otras misiones. Querés reutilizarlos también acá?\n"+usedByAnime.map(x=>"MAL #"+x.animeId+": "+x.missions.map(m=>m.title).join(", ")).join("\n"))) return;
    const now = new Date().toISOString();
    const missionId=crypto.randomUUID();
    const history=selectedAnime.map(animeId=>({animeId,action:"assigned" as const,at:now,relatedMissionIds:missions.filter(m=>m.assignedAnimeIds.includes(animeId)).map(m=>m.id)}));
    const mission: Mission = { id:missionId, challengeId:activeChallengeId, categoryId:missionCategory, title:missionTitle.trim(), description:missionDescription.trim(), requirements:[], objectives:missionObjectivesDraft.map(item=>({id:item.id,name:(item.unit==="anime"?"Anime":"Episodios")+(item.mediaType==="all"?"": " · "+item.mediaType),targetCount:Number(item.target),unit:item.unit,scope:"assigned" as const,...(item.mediaType!=="all"?{criteria:{id:crypto.randomUUID(),combinator:"AND" as const,conditions:[{id:crypto.randomUUID(),field:"animeType",operator:"equals" as const,value:item.mediaType}]}}:{})})), assignedAnimeIds:selectedAnime, assignmentHistory:history, status:selectedAnime.length?"in_progress":"unassigned", order:missions.length, createdAt:now, updatedAt:now };
    setAllMissions(old=>[...old,mission]); addActivity("mission","Misión creada",mission.title,{missionId}); setMissionTitle(""); setMissionDescription(""); setSelectedAnime([]); setMissionObjectivesDraft([]);setShowMissionForm(false); setNotice("Misión creada. La asignación de anime quedó bajo tu control.");
  }
  function workspacePayload() {
    return {categories:allCategories,missions:allMissions,challenges,activeChallengeId,criteriaPacks,favorites,feedPosts,externalEntries,cachedEntries:entries,ruleTemplates,activityLog,dateOverrides,profiles,activeProfileId,commands};
  }
  const latestWorkspace=useRef(workspacePayload());
  const currentWorkspace=workspacePayload();
  useEffect(()=>{latestWorkspace.current=currentWorkspace;});
  useEffect(()=>{
    void readBackupHistory().then(setBackupHistory).catch(()=>setBackupError("El historial local no está disponible en este navegador."));
  },[]);
  function workspaceMatches(snapshot:ReturnType<typeof workspacePayload>) {
    return Object.entries(snapshot).every(([key,value])=>latestWorkspace.current[key as keyof typeof snapshot]===value);
  }
  async function checkpoint(reason:string,backup=createBackupPayload(latestWorkspace.current,{username:"VonPeco"})) {
    await saveBackupCheckpoint(reason,backup);
    void readBackupHistory().then(setBackupHistory).catch(()=>{});
  }
  async function beforeDeletion(reason:string) {
    try {
      const local=latestWorkspace.current;
      await checkpoint(reason,createBackupPayload(local));
      if(workspaceMatches(local))return true;
      setNotice("El espacio cambió mientras se guardaba la copia. Volvé a intentar.");
      return false;
    }
    catch {setNotice("Se conservó el contenido porque no se pudo guardar una copia.");return false;}
  }
  async function updateFeed(posts:FeedPost[]) {
    const nextIds=new Set(posts.map(post=>post.id));
    const removed=feedPosts.filter(post=>!nextIds.has(post.id));
    if(!removed.length){setFeedPosts(posts);return;}
    if(!await beforeDeletion("Antes de eliminar contenido del Feed"))return;
    setFeedPosts(current=>current.filter(post=>!removed.includes(post)));
  }
  function applyWorkspacePayload(value:unknown) {
    if(!isRecord(value)||!Array.isArray(value.categories)||!Array.isArray(value.missions)||!Array.isArray(value.externalEntries)||!Array.isArray(value.cachedEntries))throw new Error("El espacio remoto no contiene una estructura AWC válida.");
    const validation=validateStoredWorkspace(value,{
      isCategory,isMission,isEntry,isRuleTemplate,isActivityEntry,isDateOverride,
      isCommandProfile,isQuickCommand,isCriteriaPack,sections
    });
    if(!validation.ok)throw new Error("El espacio remoto no superó las validaciones: "+validation.error);
    const migrated = migrateWorkspaceChallenges(value);
    setChallenges(migrated.challenges);setActiveChallengeId(migrated.activeChallengeId);
    setAllCategories(migrated.categories.map((category:any,index:number)=>({...category,kind:category.kind==="official"?"official":"custom",order:typeof category.order==="number"?category.order:index})));
    setAllMissions(migrated.missions);setExternalEntries(value.externalEntries);setEntries(error?value.cachedEntries:entries);
    setRuleTemplates(Array.isArray(value.ruleTemplates)?value.ruleTemplates:[]);
    setFavorites((value.favorites??{}) as Favorites);
    setFeedPosts(Array.isArray(value.feedPosts)?value.feedPosts as FeedPost[]:[]);
    setCriteriaPacks(Array.isArray(value.criteriaPacks)?value.criteriaPacks as CriteriaPack[]:[]);
    setActivityLog(migrated.activityLog);
    setDateOverrides(isRecord(value.dateOverrides)?value.dateOverrides as Record<string,DateOverride>:{});
    if(Array.isArray(value.profiles)&&value.profiles.length)setProfiles(value.profiles);
    if(typeof value.activeProfileId==="string")setActiveProfileId(value.activeProfileId);
    if(Array.isArray(value.commands))setCommands(value.commands.map((command:any)=>command.id==="cmd-sync"&&command.name==="Sincronizar MAL"?{...command,name:"Actualizar MAL (solo lectura)"}:command));
  }
  async function uploadCloud(baseVersion:number,code=parseSyncCode(syncCode)) {
    if(!code)throw new Error("Ingresá un código de sincronización válido.");
    const payload=workspacePayload();const snapshot=await hashWorkspaceSnapshot(JSON.stringify(payload));const encrypted=await encryptWorkspace(payload,code.secret);
    if(encrypted.ciphertext.length>1800000)throw new Error("El espacio ocupa demasiado para el límite de D1. Descargá un respaldo y reducí la caché de MAL antes de sincronizar.");
    const authKey=await deriveWorkspaceAuthKey(code.secret);
    const authorization=baseVersion===0?{authKey}:{auth:await signWorkspaceUpdate(authKey,baseVersion,encrypted)};
    const response=await fetch(cloudWorkerUrl+"/api/workspace?id="+encodeURIComponent(code.id),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({baseVersion,...encrypted,...authorization})});
    const body=await response.json();
    if(response.status===409){setCloudConflict({version:body.version,record:body.record});setCloudStatus("Hay cambios de otro dispositivo que requieren resolver un conflicto.");return false;}
    if(!response.ok)throw new Error(body.error||"No se pudo guardar el espacio cifrado.");
    setCloudVersion(body.version);setLastSyncedSnapshot(snapshot);setCloudStatus("Sincronizado · versión "+body.version);setCloudConflict(null);return true;
  }
  async function publishPublicSnapshot() {
    const code=parseSyncCode(syncCode);
    const slug=publicSlugDraft.trim().toLowerCase();
    if(!code){setPublicStatus("Primero configurá la sincronización cifrada.");return;}
    if(!/^[a-z0-9-]{3,48}$/.test(slug)){setPublicStatus("Usá entre 3 y 48 caracteres: letras, números y guiones.");return;}
    const animeById=new Map<number,Entry>();
    [...entries,...externalEntries].forEach(entry=>{const id=entry.node?.id;if(typeof id==="number")animeById.set(id,entry);});
    const publicChallenges=challenges.filter(challenge=>challenge.status!=="abandoned").map(challenge=>{
      const packs=criteriaPacks.filter(pack=>pack.challengeId===challenge.id);
      const historical=packs.filter(p=>p.source==="historical_bbcode");
      const levels=historical.length?[...new Set(historical.flatMap(p=>p.criteria.map(c=>c.group)))]:["easy","medium","hard"];
      const categories=levels.map(level=>{
        const criteria=packs.flatMap(pack=>pack.criteria.filter(item=>!item.retired&&(historical.length?item.group===level:item.difficulty.includes(level as "easy"|"medium"|"hard"))).map(item=>({
          id:item.id,order:historical.length?Number(item.id.split("-").pop()):item.order,title:historical.length?item.title.replace(/^\(\d+\)\s*/,""):item.title||item.sourceText,status:item.status,
          startDate:historical.length?item.notes.match(/Started: (\d{4}-\d{2}-\d{2})/)?.[1]:undefined,finishDate:historical.length?item.notes.match(/Finished: (\d{4}-\d{2}-\d{2})/)?.[1]:undefined,
          anime:item.assignedAnimeIds.map(id=>{const entry=animeById.get(id);return {id,title:entry?.node?.title??("MAL #"+id),posterUrl:entry?.node?.main_picture?.medium};})
        })));
        return {id:challenge.id+"-"+level,name:historical.length?level:level==="easy"?"Easy":level==="medium"?"Medium":"Hard",criteria};
      }).filter(category=>category.criteria.length>0);
      return {id:challenge.id,name:challenge.name,year:challenge.year,description:challenge.description,categories};
    });
    const publication={title:"Anime Challenges",updatedAt:new Date().toISOString(),challenges:publicChallenges,feedPosts:publicFeed(feedPosts),favorites:Object.entries(favorites).filter(([,item])=>item.candidateIds.length).map(([year,item])=>({year:Number(year),winnerId:item.winnerId,anime:item.candidateIds.map(id=>({id,title:animeById.get(id)?.node?.title??("MAL #"+id),posterUrl:animeById.get(id)?.node?.main_picture?.medium}))}))};
    const serialized=JSON.stringify(publication);
    if(serialized.length>500000){setPublicStatus("La publicación es demasiado grande. Reducí la cantidad de consignas o anime asignados.");return;}
    setPublicStatus("Publicando una copia pública independiente...");
    try{
      const updatedAt=publication.updatedAt;
      const authKey=await deriveWorkspaceAuthKey(code.secret);
      const auth=await signWorkspaceUpdate(authKey,0,{updatedAt,iv:slug,ciphertext:serialized});
      const response=await fetch(cloudWorkerUrl+"/api/publication?id="+encodeURIComponent(code.id),{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({slug,updatedAt,publication,auth})});
      const body=await response.json();
      if(!response.ok)throw new Error(body.error||"No se pudo publicar el challenge.");
      setPublicStatus("Publicado correctamente: "+new URL(import.meta.env.BASE_URL !== "/" && slug === "vonpeco-challenges" ? import.meta.env.BASE_URL : import.meta.env.BASE_URL+"share/"+encodeURIComponent(slug),window.location.origin).href);
    }catch(error){setPublicStatus(error instanceof Error?error.message:"No se pudo publicar el challenge.");}
  }
  async function syncCloud() {
    const code=parseSyncCode(syncCode);
    if(!code){setCloudStatus("Ingresá o generá un código de sincronización.");return;}
    if(cloudSyncInFlight.current||backupInFlight.current)return;const requestedWorkspace=workspacePayload();cloudSyncInFlight.current=true;setCloudBusy(true);setCloudStatus("Conectando con el espacio cifrado...");
    try {
      const response=await fetch(cloudWorkerUrl+"/api/workspace?id="+encodeURIComponent(code.id));
      const remote=await response.json();
      if(!response.ok)throw new Error(remote.error||"No se pudo consultar la sincronización.");
      const snapshot=await hashWorkspaceSnapshot(JSON.stringify(workspacePayload()));
      const localEmpty=Object.keys(favorites).length===0&&feedPosts.length===0&&allMissions.length===0&&allCategories.length===0&&criteriaPacks.length===0&&challenges.every(item=>["awc-2027","90s-decade"].includes(item.id))&&externalEntries.length===0&&ruleTemplates.length===0&&activityLog.length===0&&Object.keys(dateOverrides).length===0&&profiles.length===1&&profiles[0].id==="general"&&activeProfileId==="general"&&commands.length===4&&commands.every(command=>{const defaults=[{id:"cmd-dashboard",name:"Inicio",action:"navigate",target:"Dashboard",scope:"global",favorite:true},{id:"cmd-challenges",name:"Misiones",action:"navigate",target:"Challenges",scope:"global",favorite:true},{id:"cmd-sync",name:"Actualizar MAL (solo lectura)",action:"sync",scope:"global",favorite:true},{id:"cmd-backup",name:"Respaldos",action:"backup",scope:"global",favorite:false}];const original=defaults.find(item=>item.id===command.id);return !!original&&(command.name===original.name||(command.id==="cmd-sync"&&command.name==="Sincronizar MAL"))&&command.action===original.action&&command.target===original.target&&command.scope===original.scope&&command.favorite===original.favorite;});
      const decision=decideCloudSync({remoteVersion:remote.version,localVersion:cloudVersion,localSnapshot:snapshot,lastSyncedSnapshot,localEmpty,hasRemoteRecord:!!remote.record});
      if(decision==="already-synced"){setCloudStatus("Ya está sincronizado · versión "+remote.version);return;}
      if(decision==="upload"){await uploadCloud(remote.version,code);return;}
      if(decision==="restore"&&remote.record){const restored=await decryptWorkspace(remote.record,code.secret);if(!localEmpty)await checkpoint("Antes de sincronizar desde la nube",createBackupPayload(requestedWorkspace));if(!workspaceMatches(requestedWorkspace)){setCloudConflict({version:remote.version,record:remote.record});setCloudStatus("Hubo cambios locales durante la sincronización.");return;}applyWorkspacePayload(restored);setCloudVersion(remote.version);setLastSyncedSnapshot(await hashWorkspaceSnapshot(JSON.stringify(restored)));setCloudStatus("Espacio restaurado desde la nube · versión "+remote.version);return;}
      if(remote.record){setCloudConflict({version:remote.version,record:remote.record});setCloudStatus("Conflicto detectado. Elegí qué versión conservar.");}
      else if(decision==="remote-missing"){setCloudStatus("La copia remota ya no existe. Para evitar sobrescribirla, revisá el código o recuperá un respaldo.");}
    } catch(error) {setCloudStatus(error instanceof Error?error.message:"No se pudo sincronizar el espacio.");}
    finally {cloudSyncInFlight.current=false;setCloudBusy(false);}
  }
  async function resolveCloudConflict(choice:"remote"|"local") {
    if(!cloudConflict)return;
    const code=parseSyncCode(syncCode);if(!code||cloudSyncInFlight.current)return;
    cloudSyncInFlight.current=true;setCloudBusy(true);
    try {
      if(choice==="remote"){const local=latestWorkspace.current;const restored=await decryptWorkspace(cloudConflict.record,code.secret);await checkpoint("Antes de usar la copia de la nube",createBackupPayload(local));if(!workspaceMatches(local))throw Error("Hubo cambios locales. Volvé a revisar el conflicto.");applyWorkspacePayload(restored);setCloudVersion(cloudConflict.version);setLastSyncedSnapshot(await hashWorkspaceSnapshot(JSON.stringify(restored)));setCloudConflict(null);setCloudStatus("Se restauró la versión de la nube.");}
      else {
        const local=latestWorkspace.current;
        const remote=await decryptWorkspace(cloudConflict.record,code.secret);
        if(!isRecord(remote)||!Array.isArray(remote.categories)||!Array.isArray(remote.missions)||!Array.isArray(remote.externalEntries))throw Error("No se pudo verificar la copia de la nube. El conflicto sigue pendiente.");
        await checkpoint("Copia de la nube antes de conservar este dispositivo",createBackupPayload(remote));
        if(!workspaceMatches(local))throw Error("Hubo cambios locales. Volvé a revisar el conflicto.");
        await uploadCloud(cloudConflict.version,code);
      }
    } catch(error) {setCloudStatus(error instanceof Error?error.message:"No se pudo resolver el conflicto.");}
    finally {cloudSyncInFlight.current=false;setCloudBusy(false);}
  }
  function executeCommand(command:QuickCommand) {
    setQuickMenuOpen(false);
    if(command.action==="navigate"&&command.target)setActive(command.target);
    if(command.action==="sync")void loadAnime();
    if(command.action==="cloud-sync")void syncCloud();
    if(command.action==="new-mission"){setActive("Challenges");setShowMissionForm(true);}
    if(command.action==="new-category"){setActive("Challenges");setShowCategoryForm(true);}
    if(command.action==="backup")setActive("Import");
    if(command.action==="copy-text"&&command.payload){if(navigator.clipboard?.writeText)void navigator.clipboard.writeText(command.payload).then(()=>setNotice("Texto copiado al portapapeles.")).catch(()=>setNotice("No se pudo copiar el texto en este navegador."));else setNotice("Este navegador no permite copiar automáticamente.");}
  }
  function saveCommandDraft() {
    const name=commandNameDraft.trim();if(!name)return;
    const command:QuickCommand={id:editingCommandId??crypto.randomUUID(),name,action:commandActionDraft,target:commandActionDraft==="navigate"?commandTargetDraft:undefined,payload:commandActionDraft==="copy-text"?commandTextDraft:undefined,scope:commandScopeDraft,profileId:commandScopeDraft==="profile"?activeProfileId:undefined,favorite:editingCommandId?commands.find(c=>c.id===editingCommandId)?.favorite??false:false};
    setCommands(old=>editingCommandId?old.map(c=>c.id===editingCommandId?command:c):[...old,command]);
    addActivity("command",editingCommandId?"Comando editado":"Comando creado",name);
    setShowCommandForm(false);setEditingCommandId(null);setCommandNameDraft("");
  }
  function startEditCommand(command:QuickCommand) {
    setEditingCommandId(command.id);setCommandNameDraft(command.name);setCommandTextDraft(command.payload??"");setCommandActionDraft(command.action);setCommandTargetDraft(command.target??"Challenges");setCommandScopeDraft(command.scope);if(command.scope==="profile"&&command.profileId)setActiveProfileId(command.profileId);setShowCommandForm(true);
  }
  function duplicateCommand(command:QuickCommand) {
    setCommands(old=>[...old,{...command,id:crypto.randomUUID(),name:command.name+" (copia)",favorite:false}]);
    setNotice("Comando duplicado.");
  }
  function addCommandProfile() {
    const name=newProfileName.trim();if(!name||profiles.some(p=>p.name.toLowerCase()===name.toLowerCase()))return;
    const profile={id:crypto.randomUUID(),name};setProfiles(old=>[...old,profile]);setActiveProfileId(profile.id);setNewProfileName("");addActivity("command","Perfil de comandos creado",name);
  }
  function exportCommands() {
    const data={format:"awc2027-commands",version:1,profiles,commands};
    const url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:"application/json"}));
    const link=document.createElement("a");link.href=url;link.download="awc2027-comandos.json";link.click();URL.revokeObjectURL(url);
  }
  async function importCommands(file:File) {
    try {
      const data=JSON.parse(await file.text());
      const validation=validateCommandBundle(data,sections);
      if(!validation.ok)throw new Error(validation.error);
      if(!window.confirm("Importar estos perfiles y comandos reemplazará la configuración actual. Continuar?"))return;
      setProfiles(data.profiles);setCommands(data.commands);setActiveProfileId(data.profiles[0]?.id??"general");setNotice("Perfiles y comandos importados.");
    } catch(e) { setNotice(e instanceof Error?e.message:"No se pudo importar el archivo."); }
  }
  function openDateEditor(missionId:string,animeId:number) {
    const entry=[...entries,...externalEntries].find(item=>item.node?.id===animeId);
    const saved=dateOverrides[String(animeId)];
    setDateDraft({start:saved&&Object.prototype.hasOwnProperty.call(saved,"startDateEdited")?saved.startDateEdited??"":saved?.startDateOriginal??entry?.list_status?.start_date??"",finish:saved&&Object.prototype.hasOwnProperty.call(saved,"finishDateEdited")?saved.finishDateEdited??"":saved?.finishDateOriginal??entry?.list_status?.finish_date??""});
    setDateEditor({missionId,animeId});
  }
  function saveAnimeDates() {
    if(!dateEditor)return;
    const key=String(dateEditor.animeId);
    const entry=[...entries,...externalEntries].find(item=>item.node?.id===dateEditor.animeId);
    const nextOverrides={...dateOverrides,[key]:{...dateOverrides[key],startDateOriginal:dateOverrides[key]?.startDateOriginal??entry?.list_status?.start_date??null,finishDateOriginal:dateOverrides[key]?.finishDateOriginal??entry?.list_status?.finish_date??null,startDateEdited:dateDraft.start,finishDateEdited:dateDraft.finish}};
    setDateOverrides(nextOverrides);
    setAllMissions(old=>old.map(m=>({...m,validationResults:m.requirements.map(rule=>{const previous=m.validationResults?.find(result=>result.ruleId===rule.id);if(rule.mode==="automatic")return evaluateAutomaticRule(rule,m.assignedAnimeIds,[...entries,...externalEntries],nextOverrides);if(rule.mode==="mixed")return evaluateMixedRule(rule,m.assignedAnimeIds,previous,[...entries,...externalEntries],nextOverrides);return previous??{ruleId:rule.id,status:"pending" as const,message:"Requiere confirmación manual"};})})));
    addActivity("date","Fechas de anime editadas",animeByIdSafe(dateEditor.animeId)??("MAL #"+dateEditor.animeId),{missionId:dateEditor.missionId,animeId:dateEditor.animeId});
    setDateEditor(null);
  }
  function assignAnime(missionId:string, animeId:number) {
    if(missions.find(m=>m.id===missionId)?.assignedAnimeIds.includes(animeId))return;
    const targetMission=missions.find(m=>m.id===missionId);
    if(!targetMission)return;
    const reuse=checkAnimeReuse({animeId,targetMission,missions,policy:activeChallenge?.reusePolicy});
    if(!reuse.allowed){setNotice(reuse.reason);return;}
    const usedMissions = missions.filter(m=>m.id!==missionId && m.assignedAnimeIds.includes(animeId));
    if (usedMissions.length && !window.confirm("Este anime ya está asignado a "+usedMissions.map(m=>"«"+m.title+"»").join(", ")+". Querés reutilizarlo también en esta misión?")) return;
    const at=new Date().toISOString();
    setAllMissions(old=>old.map(m=>{if(m.id!==missionId)return m;const already=m.assignedAnimeIds.includes(animeId);if(already)return m;const ids=[...m.assignedAnimeIds,animeId];return {...m,assignedAnimeIds:ids,assignmentHistory:[...(m.assignmentHistory??[]),{animeId,action:"assigned" as const,at,relatedMissionIds:usedMissions.map(x=>x.id)}],status:"in_progress",validationResults:(m.validationResults??[]).map(v=>{const rule=m.requirements.find(r=>r.id===v.ruleId);return rule?.mode==="automatic"?evaluateAutomaticRule(rule,ids):rule?.mode==="mixed"?evaluateMixedRule(rule,ids,v):v;}),updatedAt:at};}));
    addActivity("assignment","Anime asignado",(animeByIdSafe(animeId)??"MAL #"+animeId)+" · "+(missions.find(m=>m.id===missionId)?.title??"Misión"),{missionId,animeId});
  }
  async function lookupAndAssignAnime(missionId:string) {
    const raw=malIdDraft.trim();
    if (!/^\d+$/.test(raw) || Number(raw)<=0) { setNotice("Ingresá un MAL ID numérico válido."); return; }
    const id=Number(raw);
    setMalIdLoading(true);
    try {
      let found=[...entries,...externalEntries].find(e=>e.node?.id===id);
      if (!found) {
        const response=await fetch(workerUrl+"/api/anime/"+id);
        const data=await response.json();
        if (!response.ok) throw new Error(data.error || (response.status===404?"No encontramos ese anime en MAL.":"No se pudo consultar MyAnimeList."));
        if (!data?.id || !data?.title) throw new Error("MyAnimeList no devolvió una ficha válida para ese ID.");
        found={node:{id:data.id,title:data.title,main_picture:data.main_picture}};
        setExternalEntries(old=>old.some(e=>e.node?.id===id)?old:[...old,found!]);
      }
      assignAnime(missionId,id);
      setMalIdEditor(null);setMalIdDraft("");setNotice("Anime encontrado y asignado manualmente.");
    } catch(e) { setNotice(e instanceof Error?e.message:"No se pudo buscar ese MAL ID."); }
    finally { setMalIdLoading(false); }
  }
  function evaluateAutomaticRule(rule:ValidationRule,animeIds:number[],availableEntries:Entry[]=[...entries,...externalEntries],dateData:Record<string,DateOverride>=dateOverrides):ValidationResult {
    return evaluateAutomaticRuleCore(rule,animeIds,availableEntries,dateData);
  }
  function evaluateMixedRule(rule:ValidationRule,animeIds:number[],previous?:ValidationResult,availableEntries:Entry[]=[...entries,...externalEntries],dateData:Record<string,DateOverride>=dateOverrides):ValidationResult {
    return evaluateMixedRuleCore(rule,animeIds,previous,availableEntries,dateData);
  }
  function startEditRule(missionId:string, rule:ValidationRule) {
    setEditingRuleId(rule.id);setRuleEditor({missionId,mode:rule.mode==="manual"?"manual":rule.mode==="mixed"?"mixed":"automatic"});setRuleNameDraft(rule.name);setRuleTemplateLinkId(rule.templateId??null);setTemplateChoiceId(rule.templateId??"");setTemplateLinkTouched(false);
    const fallback:RuleGroup={id:crypto.randomUUID(),combinator:"AND",conditions:rule.condition?[rule.condition]:[]};
    setRuleLogicDraft(JSON.parse(JSON.stringify(rule.logic??fallback)));
    
  }
  function saveRuleDraft() {
    if (!ruleEditor) return;
    const mission=missions.find(m=>m.id===ruleEditor.missionId);
    if (!mission) return;
    const previous=editingRuleId?mission.requirements.find(r=>r.id===editingRuleId):undefined;
    let rule:ValidationRule;
    if (ruleEditor.mode==="manual") {
      if (!ruleNameDraft.trim()) return;
      rule={id:previous?.id??crypto.randomUUID(),name:ruleNameDraft.trim(),mode:"manual",manualConfirmationRequired:true,allowComment:true,templateId:templateLinkTouched?ruleTemplateLinkId??undefined:previous?.templateId};
    } else {
      const validLeaves:RuleCondition[]=[];
      const collect=(group:RuleGroup)=>group.conditions.forEach(item=>{if("conditions" in item)collect(item);else if(item.operator==="is_present"||String(item.value??"").trim())validLeaves.push(item);});
      collect(ruleLogicDraft);
      if(!validLeaves.length)return;
      if(validLeaves.some(condition=>condition.operator!=="is_present"&&!isValidRuleNumericValue(condition.field,condition.value))){setNotice("Ingresá un MAL ID numérico válido.");return;}
      const clean=(group:RuleGroup):RuleGroup=>({...group,conditions:group.conditions.filter(item=>"conditions" in item?hasRuleCondition(item):item.operator==="is_present"||String(item.value??"").trim().length>0).map(item=>"conditions" in item?clean(item):{...item,value:item.field==="malId"||["malScore","malRating","episodesWatched","animeYear","episodeCount","malMembers","malPopularity","malRank","malScoringUsers","averageDurationMinutes"].includes(item.field)?Number(item.value):String(item.value).trim()})});
      const logic=clean(ruleLogicDraft);
      const name=validLeaves.map(condition=>(condition.field==="title"?"Título":condition.field==="titleEnglish"?"Título en inglés":condition.field==="animeStatus"?"Estado de emisión":condition.field==="contentRating"?"Clasificación de contenido":condition.field==="nsfw"?"Categoría NSFW":condition.field==="malRank"?"Ranking MAL":condition.field==="malScoringUsers"?"Usuarios que puntuaron":condition.field==="averageDurationMinutes"?"Duración promedio":condition.field==="malId"?"MAL ID":condition.field==="malStatus"?"Estado MAL":condition.field==="malScore"?"Puntaje MAL":condition.field==="malRating"?"Puntaje medio MAL":condition.field==="animeYear"?"Año de estreno":condition.field==="animeSeason"?"Temporada":condition.field==="episodeCount"?"Episodios totales":condition.field==="genre"?"Género":condition.field==="studio"?"Estudio":condition.field==="source"?"Origen":condition.field==="malMembers"?"Miembros MAL":condition.field==="malPopularity"?"Popularidad MAL":condition.field==="episodesWatched"?"Episodios vistos":condition.field==="startDate"?"Fecha de inicio":"Fecha de finalización")+" "+({equals:"es",not_equals:"no es",contains:"contiene",greater_than:"es mayor que",less_than:"es menor que",after:"es posterior a",before:"es anterior a",is_present:"tiene un valor"} as Record<string,string>)[condition.operator]+" "+String(condition.value??"")).join(" · ");
      rule={id:previous?.id??crypto.randomUUID(),name:ruleEditor.mode==="mixed"?(ruleNameDraft.trim()||name):name,mode:ruleEditor.mode==="mixed"?"mixed":"automatic",condition:validLeaves[0],logic,manualConfirmationRequired:ruleEditor.mode==="mixed",allowComment:true,templateId:templateLinkTouched?ruleTemplateLinkId??undefined:previous?.templateId};
    }
    let detachedLinkedTemplate=false;
    if(previous?.templateId&&!templateLinkTouched){
      const linkedTemplate=ruleTemplates.find(item=>item.id===previous.templateId);
      if(hasLinkedTemplateDrift(rule,linkedTemplate)){rule={...rule,templateId:undefined};detachedLinkedTemplate=true;}
    }
    const previousResult=previous?mission.validationResults?.find(v=>v.ruleId===rule.id):undefined;
    const result=rule.mode==="automatic"?evaluateAutomaticRule(rule,mission.assignedAnimeIds):rule.mode==="mixed"?evaluateMixedRule(rule,mission.assignedAnimeIds,previousResult?{...previousResult,manualConfirmed:false}:undefined):previous?{ruleId:rule.id,status:"pending" as const,manualConfirmed:false,message:"El requisito fue editado y necesita una nueva confirmación manual."}:{ruleId:rule.id,status:"pending" as const,message:"Requiere confirmación manual"};
    setAllMissions(old=>old.map(m=>m.id===mission.id?{...m,requirements:previous?m.requirements.map(r=>r.id===rule.id?rule:r):[...m.requirements,rule],validationResults:[...(m.validationResults??[]).filter(v=>v.ruleId!==rule.id),result],updatedAt:new Date().toISOString()}:m));
    addActivity("validation",previous?"Requisito editado":"Requisito creado",rule.name,{missionId:mission.id});
    setRuleEditor(null);setEditingRuleId(null);setRuleNameDraft("");setTemplateChoiceId("");setRuleTemplateLinkId(null);setTemplateLinkTouched(false);setRuleLogicDraft({id:crypto.randomUUID(),combinator:"AND",conditions:[{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]});setNotice(detachedLinkedTemplate?"Requisito actualizado y desvinculado de su plantilla para no alterar otras misiones.":previous?"Requisito actualizado.":"Requisito agregado.");
  }
  function openCommentEditor(missionId:string,ruleId:string) {
    const current=missions.find(m=>m.id===missionId)?.validationResults?.find(v=>v.ruleId===ruleId)?.comment??"";
    setCommentDraft(current);setCommentEditor({missionId,ruleId});
  }
  function saveRuleComment() {
    if (!commentEditor) return;
    setAllMissions(old=>old.map(m=>m.id===commentEditor.missionId?{...m,validationResults:(m.validationResults??[]).map(v=>v.ruleId===commentEditor.ruleId?{...v,comment:commentDraft.trim(),checkedAt:new Date().toISOString()}:v),updatedAt:new Date().toISOString()}:m));
    addActivity("validation","Comentario actualizado",commentDraft.trim()||"Comentario eliminado",{missionId:commentEditor.missionId});
    setCommentEditor(null);
  }
  function removeRule(missionId:string,ruleId:string) {
    if (!window.confirm("Eliminar este requisito y su resultado de validación?")) return;
    const removed=missions.find(m=>m.id===missionId)?.requirements.find(r=>r.id===ruleId);
    setAllMissions(old=>old.map(m=>m.id===missionId?{...m,requirements:m.requirements.filter(r=>r.id!==ruleId),validationResults:(m.validationResults??[]).filter(v=>v.ruleId!==ruleId),updatedAt:new Date().toISOString()}:m));
    addActivity("validation","Requisito eliminado",removed?.name??"Requisito",{missionId});
  }
  function confirmRule(missionId:string, ruleId:string, confirmed:boolean) {
    const rule=missions.find(m=>m.id===missionId)?.requirements.find(r=>r.id===ruleId);
    const ruleName=rule?.name??"Requisito";
    setAllMissions(old=>old.map(m=>m.id===missionId?{...m,validationResults:(m.validationResults??[]).map(v=>{if(v.ruleId!==ruleId)return v;const checkedAt=new Date().toISOString();if(rule?.mode==="mixed"){const auto=evaluateAutomaticRule(rule,m.assignedAnimeIds);const status=auto.status==="failed"?"failed":auto.status==="passed"&&confirmed?"passed":"pending";return {...auto,status,manualConfirmed:confirmed,checkedAt,message:status==="passed"?"Validación automática y confirmación manual completas.":auto.status==="failed"?auto.message:"Falta completar ambas partes de la validación."};}return {...v,status:confirmed?"passed":"pending",manualConfirmed:confirmed,checkedAt,message:confirmed?"Confirmada manualmente":"Pendiente de confirmación"};}),updatedAt:new Date().toISOString()}:m));
    addActivity("validation",confirmed?"Validación confirmada":"Validación reabierta",ruleName,{missionId});
  }
  function removeAnime(missionId:string, animeId:number) {
    const at=new Date().toISOString();
    setAllMissions(old=>old.map(m=>{if(m.id!==missionId)return m;const ids=m.assignedAnimeIds.filter(id=>id!==animeId);if(ids.length===m.assignedAnimeIds.length)return m;return {...m,assignedAnimeIds:ids,assignmentHistory:[...(m.assignmentHistory??[]),{animeId,action:"removed" as const,at}],status:ids.length===0?"unassigned":m.status,validationResults:(m.validationResults??[]).map(v=>{const rule=m.requirements.find(r=>r.id===v.ruleId);return rule?.mode==="automatic"?evaluateAutomaticRule(rule,ids):v;}),updatedAt:at};}));
    addActivity("assignment","Anime quitado",(animeByIdSafe(animeId)??"MAL #"+animeId)+" · "+(missions.find(m=>m.id===missionId)?.title??"Misión"),{missionId,animeId});
  }
  function saveRuleAsTemplate(rule:ValidationRule) {
    if(rule.templateId) {
      const template=ruleTemplates.find(item=>item.id===rule.templateId);
      const name=window.prompt("Actualizar plantilla y todas las misiones vinculadas",template?.name??rule.name);
      if(!name?.trim())return;
      const templateRule:ValidationRule=createRuleTemplateSnapshot(rule);templateRule.id=crypto.randomUUID();
      setRuleTemplates(old=>old.map(item=>item.id===rule.templateId?{...item,name:name.trim(),rule:templateRule}:item));
      setAllMissions(old=>old.map(m=>{
        const linked=m.requirements.filter(item=>item.templateId===rule.templateId);
        if(!linked.length)return m;
        const requirements=m.requirements.map(item=>item.templateId===rule.templateId?{...templateRule,id:item.id,templateId:rule.templateId}:item);
        const validationResults=(m.validationResults??[]).map(result=>{
          const linkedRule=linked.find(item=>item.id===result.ruleId);
          if(!linkedRule)return result;
          const nextRule=requirements.find(item=>item.id===result.ruleId)!;
          if(nextRule.mode==="automatic")return evaluateAutomaticRule(nextRule,m.assignedAnimeIds);
          if(nextRule.mode==="mixed")return evaluateMixedRule(nextRule,m.assignedAnimeIds,{...result,manualConfirmed:false});
          return {ruleId:result.ruleId,status:"pending" as const,manualConfirmed:false,message:"La plantilla vinculada se actualizó y requiere una nueva confirmación manual."};
        });
        return {...m,requirements,validationResults,updatedAt:new Date().toISOString()};
      }));
      addActivity("template","Plantilla vinculada actualizada",name.trim());
      setNotice("La plantilla y todas las misiones vinculadas fueron actualizadas.");
      return;
    }
    const name=window.prompt("Nombre para esta plantilla",rule.name);
    if(!name?.trim()) return;
    const copy:ValidationRule=createRuleTemplateSnapshot(rule);
    setRuleTemplates(old=>[...old,{id:crypto.randomUUID(),name:name.trim(),rule:copy,createdAt:new Date().toISOString()}]);
    addActivity("template","Plantilla guardada",name.trim());
    setNotice("Plantilla guardada en tu biblioteca global.");
  }
  function applyRuleTemplate(templateId:string,linked=false) {
    const template=ruleTemplates.find(t=>t.id===templateId);
    if(!template||!ruleEditor) return;
    const rule=template.rule;
    setTemplateChoiceId(templateId);setRuleTemplateLinkId(linked?templateId:null);setTemplateLinkTouched(true);
    setRuleNameDraft(rule.name);
    setRuleLogicDraft(JSON.parse(JSON.stringify(rule.logic??{id:crypto.randomUUID(),combinator:"AND",conditions:rule.condition?[rule.condition]:[]})));
    setRuleEditor({missionId:ruleEditor.missionId,mode:rule.mode==="manual"?"manual":rule.mode==="mixed"?"mixed":"automatic"});
  }
  function exportBackup() {
    if(!storageWritable){setNotice("El respaldo se deshabilitó porque los datos locales no pudieron validarse. Importá una copia válida para recuperar el guardado.");return;}
    const backup=createBackupPayload({categories:allCategories,missions:allMissions,challenges,activeChallengeId,criteriaPacks,favorites,feedPosts,externalEntries,cachedEntries:entries,ruleTemplates,activityLog,dateOverrides,profiles,activeProfileId,commands});
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="awc2027-vonpeco-backup-"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    addActivity("backup","Respaldo descargado","Se generó una copia JSON del espacio AWC."); setNotice("Respaldo descargado correctamente.");
  }
  function exportRecoveryCopy() {
    if(recoveryRaw===null){setNotice("No hay una copia de recuperación disponible para exportar.");return;}
    const blob=new Blob([recoveryRaw],{type:"application/json"});
    const url=URL.createObjectURL(blob);
    const link=document.createElement("a");
    link.href=url;link.download="awc2027-vonpeco-recovery-"+new Date().toISOString().slice(0,10)+".json";
    document.body.appendChild(link);link.click();link.remove();URL.revokeObjectURL(url);
    setNotice("Se descargó la copia de recuperación original. No se modificó el espacio guardado.");
  }
  function restoreRecoveryCopy() {
    if(recoveryRaw===null){setNotice("No hay una copia de recuperación disponible.");return;}
    const result=validateRecoveryPayload(recoveryRaw,{
      isCategory,isMission,isEntry,isRuleTemplate,isActivityEntry,isDateOverride,
      isCommandProfile,isQuickCommand,isCriteriaPack,sections
    });
    if(!result.ok){setNotice("La copia de recuperación no se puede restaurar automáticamente: "+result.error+" Descargala para conservarla y revisarla.");return;}
    if(!window.confirm("La copia de recuperación superó las validaciones. Esto reemplazará el espacio AWC actual de este navegador. La copia original .recovery se conservará sin cambios. Querés continuar?"))return;
    const restored=restoreBackupPayload(createBackupPayload(result.workspace,{username:"VonPeco"}) as any);
    const migrated = migrateWorkspaceChallenges(restored);setChallenges(migrated.challenges);setActiveChallengeId(migrated.activeChallengeId);setFavorites(restored.favorites as Favorites);setFeedPosts(restored.feedPosts as FeedPost[]);setCriteriaPacks(Array.isArray(restored.criteriaPacks)?restored.criteriaPacks as CriteriaPack[]:[]);setAllCategories(migrated.categories as Category[]);setAllMissions(migrated.missions as Mission[]);setExternalEntries(restored.externalEntries as Entry[]);setEntries(restored.cachedEntries as Entry[]);setRuleTemplates(restored.ruleTemplates as RuleTemplate[]);setActivityLog(migrated.activityLog as ActivityEntry[]);setDateOverrides(restored.dateOverrides as Record<string,DateOverride>);
    if(restored.profiles)setProfiles(restored.profiles as CommandProfile[]);else setProfiles([{id:"general",name:"General"}]);
    if(restored.activeProfileId)setActiveProfileId(restored.activeProfileId);else setActiveProfileId("general");
    if(restored.commands)setCommands(restored.commands as QuickCommand[]);
    const syncMetadata=getRecoverySyncMetadata(result.workspace);
    setSyncCode(syncMetadata.syncCode);setSyncCodeDraft(syncMetadata.syncCode);
    setCloudVersion(syncMetadata.cloudVersion);setLastSyncedSnapshot(syncMetadata.lastSyncedSnapshot);
    setStorageWritable(true);
    setNotice("Se restauró la copia validada. La copia de emergencia original sigue conservada.");
    addActivity("backup","Copia de emergencia restaurada","Se recuperó el espacio desde la copia local.");
  }
  function validateImport(value:unknown) {
    const result=validateBackup(value,{
      isCategory,isMission,isEntry,isRuleTemplate,isActivityEntry,isDateOverride,
      isCommandProfile,isQuickCommand,isCriteriaPack,sections
    });
    if(!result.ok)throw Error(result.error);
  }
  async function importBackup(file:File) {
    setBackupSelection("");
    setBackupDraft(null);
    setBackupError("");
    try {
      const data=JSON.parse(await file.text());
      validateImport(data);
      setBackupDraft({name:file.name,data});
    } catch(error) {setNotice(error instanceof Error?error.message:"No se pudo leer el archivo de respaldo.");}
  }
  function reviewCheckpoint(item:WorkspaceCheckpoint) {
    try {
      validateImport(item.backup);
      setBackupError("");
      setBackupSelection("");
      setBackupDraft({name:item.reason,data:item.backup});
    } catch(error) {
      setBackupError(error instanceof Error?error.message:"No se pudo abrir la copia.");
    }
  }
  function downloadCheckpoint(item:WorkspaceCheckpoint) {
    const url=URL.createObjectURL(new Blob([JSON.stringify(item.backup)],{type:"application/json"}));
    const link=document.createElement("a");
    link.href=url;link.download="vonpeco-respaldo-"+item.id+".json";
    link.click();
    URL.revokeObjectURL(url);
  }
  async function applyBackup(mode:"add"|"replace") {
    if(!backupDraft||backupInFlight.current||cloudSyncInFlight.current)return;
    if(mode==="replace"&&!window.confirm("Reemplazar todo el espacio con este respaldo? Se guardará una copia de tus datos actuales."))return;
    const local=latestWorkspace.current;
    const current=createBackupPayload(local,{username:"VonPeco"});
    backupInFlight.current=true;
    setBackupBusy(true);
    setBackupError("");
    try {
      const data=mode==="add"?addFromBackup(current,selectedBackup??backupDraft.data):backupDraft.data;
      validateImport(data);
      await checkpoint(mode==="add"?"Antes de agregar un respaldo":"Antes de reemplazar el espacio",current);
      if(!workspaceMatches(local))throw Error("El espacio cambió mientras se preparaba el respaldo. Revisá la vista previa y volvé a intentar.");
      const restored=restoreBackupPayload(data as Parameters<typeof restoreBackupPayload>[0]);
      const migrated=migrateWorkspaceChallenges(restored);
      setStorageWritable(true);
      setChallenges(migrated.challenges);
      setActiveChallengeId(migrated.activeChallengeId);
      setFavorites(restored.favorites as Favorites);setFeedPosts(restored.feedPosts as FeedPost[]);
      setCriteriaPacks(restored.criteriaPacks as CriteriaPack[]);
      setAllCategories(migrated.categories as Category[]);
      setAllMissions(migrated.missions as Mission[]);
      setExternalEntries(restored.externalEntries as Entry[]);
      setEntries(restored.cachedEntries as Entry[]);
      setRuleTemplates(restored.ruleTemplates as RuleTemplate[]);
      setActivityLog(migrated.activityLog as ActivityEntry[]);
      setDateOverrides(restored.dateOverrides as Record<string,DateOverride>);
      if(restored.profiles)setProfiles(restored.profiles as CommandProfile[]);
      if(restored.activeProfileId)setActiveProfileId(restored.activeProfileId);
      if(restored.commands)setCommands(restored.commands as QuickCommand[]);
      addActivity("backup",mode==="add"?"Respaldo agregado":"Respaldo restaurado",backupDraft.name);
      setBackupDraft(null);
      setNotice(mode==="add"?"Respaldo agregado. Se conservaron los datos existentes.":"Respaldo importado. La copia anterior quedó en el historial.");
    } catch(error) {
      setBackupError(error instanceof Error?error.message:"No se pudo guardar la copia previa.");
    } finally {
      backupInFlight.current=false;
      setBackupBusy(false);
    }
  }
  const backupType=backupSelection.split("/",1)[0];
  const backupId=backupSelection.slice(backupType.length+1);
  const selectedBackup=backupDraft&&(backupType==="challenge"||backupType==="post")
    ?selectBackupContent(backupDraft.data,backupType,backupId):null;
  const backupPreview=backupDraft?previewBackup(createBackupPayload(currentWorkspace),backupDraft.data):[];
  const backupChallenges=(backupDraft?.data.challenges??[]) as Challenge[];
  const backupPosts=(backupDraft?.data.feedPosts??[]) as FeedPost[];
  async function importOfficialPack(file:File) {
    try {
      if(activeChallenge?.kind!=="annual"||activeChallenge?.year!==2027){throw new Error("El paquete oficial AWC 2027 solo se puede importar dentro del desafío anual 2027.");}
      const pack=JSON.parse(await file.text());
      const validation=validateOfficialPack(pack,{
        isValidationRule,isRuleCondition,isRuleGroup
      },categories,missions);
      if(!validation.ok)throw new Error(validation.error);
      if(!window.confirm("Actualizar la estructura oficial reemplazará las categorías y misiones oficiales actuales. Tus categorías personales, misiones personalizadas y asignaciones existentes se conservarán cuando coincidan los IDs. Continuar?")) return;
      const officialCategories=pack.categories.map((item:any,index:number)=>({...item,challengeId:activeChallengeId,kind:"official" as const,order:typeof item.order==="number"?item.order:index}));
      const oldOfficial=new Map(missions.filter(item=>item.isOfficial).map(item=>[item.id,item]));
      const officialMissions=pack.missions.map((item:any,index:number)=>{
        const previous=oldOfficial.get(item.id);
        const snapshot={categoryId:item.categoryId,title:String(item.title),description:String(item.description??""),requirements:JSON.parse(JSON.stringify(item.requirements))};
        return {id:item.id,challengeId:activeChallengeId,categoryId:item.categoryId,title:snapshot.title,description:snapshot.description,requirements:JSON.parse(JSON.stringify(snapshot.requirements)),officialSnapshot:snapshot,isOfficial:true,assignedAnimeIds:previous?.assignedAnimeIds??[],assignmentHistory:previous?.assignmentHistory??[],validationResults:[],status:previous?.assignedAnimeIds?.length?"in_progress":"unassigned",order:typeof item.order==="number"?item.order:index,createdAt:previous?.createdAt??new Date().toISOString(),updatedAt:new Date().toISOString()} as Mission;
      });
      setAllCategories(old=>[...old.filter(item=>item.challengeId!==activeChallengeId||item.kind!=="official"),...officialCategories]);
      setAllMissions(old=>[...old.filter(item=>item.challengeId!==activeChallengeId||!item.isOfficial),...officialMissions]);
      addActivity("official","Paquete oficial importado",file.name);
      setNotice("Estructura oficial importada. Las misiones oficiales pueden editarse y restaurarse a su versión original.");
    } catch(error) { setNotice(error instanceof Error?error.message:"No se pudo importar el paquete oficial."); }
  }
  useEffect(() => {
    if (!publicView || !storageWritable || !syncCode || !isOnline) return;
    let cancelled = false;
    void requestPublicFeed(slug, syncCode).then(() => {
      if (!cancelled) setVerifiedOwner(syncCode);
    }).catch(() => {
      if (!cancelled) setVerifiedOwner("");
    });
    return () => { cancelled = true; };
  }, [publicView, storageWritable, syncCode, slug, isOnline]);

  if (publicView) {
    const composer = storageWritable && verifiedOwner && verifiedOwner === syncCode
      ? (onPublished: (publication: Publication) => void) => <AnimeFeed
          composerOnly
          api={cloudWorkerUrl}
          syncCode={syncCode}
          posts={feedPosts}
          onChange={updateFeed}
          anime={Array.from(new Map([...entries,...externalEntries].flatMap(e=>e.node?[[e.node.id,{id:e.node.id,title:e.node.title}] as const]:[])).values())}
          onPublish={async post => {
            const {publication} = await requestPublicFeed(slug, syncCode, post);
            if (!publication) throw new Error("No se pudo confirmar la publicación.");
            setFeedPosts(current => [...current.filter(item => item.id !== post.id), post]);
            onPublished(publication);
          }}
        />
      : undefined;
    return <PublicPage composer={composer} />;
  }

  const animeById = (id:number) => [...entries,...externalEntries].find(e=>e.node?.id===id)?.node;
  const visibleCommands=commands.filter(command=>command.scope==="global"||command.profileId===activeProfileId);
  const favoriteCommands=visibleCommands.filter(command=>command.favorite);
  return <div className="shell">
    {!isOnline&&<div className="offline-banner">Sin conexión. Tus datos guardados siguen disponibles; MAL y la nube necesitan internet.</div>}
    <aside className="sidebar">
      <a className="brand" href="#home" aria-label="yojohan. Inicio" onClick={event => { event.preventDefault(); setActive("Dashboard"); }}>
        <Brand />
      </a>
      <div className="side-label">ESPACIO DE TRABAJO</div>
      {window.location.origin==="https://vonpeco.github.io"&&<a className="account-entry-link" href="/yojohan/account/">Mi cuenta</a>}
      <ResponsiveNavigation items={sections.map(({name,Icon})=>({id:name,Icon,label:name==="Seasonal"?"Seasonal Planner":name,primary:({"Anime Feed":1,Challenges:2,Schedule:3,"Ask Peco":4} as Partial<Record<Section,number>>)[name]}))} active={active} onSelect={setActive}/>
      <div className="profile"><div className="avatar">V</div><div><b>VonPeco</b><small>MyAnimeList</small></div><span className="online"/></div>
    </aside>
    <main><header className="topbar"><span>yojohan. <i>/</i> {active==="Seasonal"?"Seasonal Planner":active}</span><div className="sync"><span className={error?"dot warn":loading?"dot loading":"dot"}/>{error?"Conexión pendiente":loading?"Consultando MAL":"MAL · SOLO LECTURA"}<button onClick={()=>void loadAnime()} aria-label="Actualizar datos desde MAL en modo de solo lectura">↻</button></div></header>
      {!storageWritable&&storageReady&&<div className="notice">El guardado automático está pausado para proteger tus datos locales. No se sobrescribió el contenido que no pudo validarse. Podés recuperar el espacio importando un respaldo válido. <button onClick={()=>setActive("Import")}>Ir a respaldos</button></div>}
      <section className="heading"><div><h1>{titles[active]}</h1>{active === "Dashboard" && <p lang="en">{BRAND_TAGLINE}</p>}</div></section>
      {notice&&<div className="notice" role="status" aria-live="polite">{notice}<button onClick={()=>setNotice("")} aria-label="Cerrar aviso">×</button></div>}
      {active==="Favorites by Year"?<><FavoritesByYear entries={entries} value={favorites} onChange={setFavorites}/><button type="button" disabled={!storageWritable||!parseSyncCode(syncCode)} onClick={()=>void publishPublicSnapshot()}>Publicar / actualizar favoritos</button><p role="status">{publicStatus}</p></>:active==="Stacks"?<Stacks key={syncCode||"local-stacks"} editable syncCode={storageWritable?syncCode:""} api={cloudWorkerUrl} slug={publicSlugDraft.trim().toLowerCase()} catalog={Array.from(new Map([...externalEntries,...entries].flatMap(e=>e.node?[[e.node.id,{id:e.node.id,title:e.node.title,image:e.node.main_picture?.medium??"",note:"",format:e.node.media_type??e.node.type,year:e.node.start_season?.year}] as const]:[])).values())} completed={entries.filter(e=>e.list_status?.status==="completed").flatMap(e=>e.node?[e.node.id]:[])}/>:active==="Seasonal"?<SeasonalPlanner key={syncCode||"local-private"} privateMode syncCode={storageWritable?syncCode:""} api={cloudWorkerUrl}/>:active==="Schedule"?<Schedule entries={entries}/>:active==="Ask Peco"?<AskInbox api={cloudWorkerUrl} slug={publicSlugDraft.trim().toLowerCase()} syncCode={syncCode}/>:active==="Anime Feed"?<><AnimeFeed api={cloudWorkerUrl} syncCode={syncCode} posts={feedPosts} onChange={updateFeed} anime={Array.from(new Map([...entries,...externalEntries].flatMap(e=>e.node?[[e.node.id,{id:e.node.id,title:e.node.title}] as const]:[])).values())}/><CommentInbox api={cloudWorkerUrl} slug={publicSlugDraft.trim().toLowerCase()} syncCode={syncCode}/></>:active==="Dashboard"?<>
        <section className="hero"><div><small>TU RECORRIDO EMPIEZA ACÁ</small><h2>Un año. Nuevos desafíos.<br/><em>Tu propia selección.</em></h2><p>Vos elegís qué anime va en cada misión.</p></div><div className="hero-art" aria-hidden="true"><span>27</span></div><footer><span>● ESPACIO PERSONAL</span><span>VONPECO / 2027</span></footer></section>
        <div className="section-title"><div><h2>Tu actividad en MAL</h2><p>Datos de tu lista personal</p></div><button onClick={()=>void loadAnime()}>Actualizar datos ↗</button></div>
        {error&&<div className="error"><b>No pudimos conectar con MyAnimeList.</b> {error} <button onClick={()=>void loadAnime()}>Reintentar</button></div>}
        <section className="stats">{[{label:"ANIME EN TU LISTA",value:stats.total,icon:"▤"},{label:"COMPLETADOS",value:stats.completed,icon:"✓"},{label:"EN PROGRESO",value:stats.watching,icon:"◷"},{label:"EN PAUSA",value:stats.onHold,icon:"Ⅱ"},{label:"ABANDONADOS",value:stats.dropped,icon:"×"},{label:"PLANIFICADOS",value:stats.planned,icon:"＋"}].map((x,i)=><article className="stat" key={x.label}><div><small>{x.label}</small><span className={"stat-icon c"+i}>{x.icon}</span></div><strong>{loading?"—":x.value}</strong><p>{["Entradas recibidas de MAL","Anime finalizados","Actualmente viendo","En pausa","Abandonados","En tu PTW"][i]}</p></article>)}</section>
        <section className="panels"><article className="panel"><div className="panel-head"><div><h2>Anime Challenge 2027</h2><p>Tu espacio de misiones</p></div><span className="tag">EN PREPARACIÓN</span></div><div className="empty"><span>✳</span><b>{missions.length?missions.length+" misiones creadas":"Las misiones empiezan cuando vos quieras"}</b><p>Las categorías oficiales se cargarán cuando estén disponibles. Mientras tanto podés crear categorías personales.</p><button className="primary" onClick={()=>setActive("Challenges")}>Abrir Challenges</button></div></article><article className="panel"><div className="panel-head"><div><h2>Conexión MAL</h2><p>Estado de la integración</p></div><span className={error?"tag offline":"tag online"}>{error?"PENDIENTE":loading?"CARGANDO":"ACTIVA"}</span></div><div className="detail"><span>Cuenta</span><b>VonPeco</b></div><div className="detail"><span>Fuente de datos</span><b>MyAnimeList API</b></div><div className="detail"><span>Última consulta</span><b>{lastSync||"—"}</b></div><button className="secondary" onClick={()=>void loadAnime()}>↻ Sincronizar ahora</button></article></section>
      </>:active==="Import"?<section className="challenge-layout">
        <div className="panel import-panel"><div className="panel-head"><div><h2>Respaldo de tu espacio AWC</h2><p>Guardá una copia de tus categorías, misiones, requisitos y asignaciones.</p></div><span className="tag online">DISPONIBLE</span></div><div className="import-actions"><button className="primary" onClick={exportBackup} disabled={!storageWritable}>↓ Descargar respaldo</button><label className="secondary import-file">↑ Importar respaldo<input type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void importBackup(file);e.currentTarget.value="";}}/></label></div><p className="storage-note">El respaldo es un archivo JSON que podés conservar y volver a importar en otro navegador o dispositivo. No modifica tu lista de MyAnimeList.</p></div>
        {backupDraft&&<div className="panel import-panel">
          <h2>Vista previa del respaldo</h2>
          <p>{backupDraft.name}</p>
          <p><b>Agregar desde el respaldo</b> conserva los datos actuales y agrega los elementos nuevos.</p>
          {backupPreview.length>0&&<div className="backup-preview-table"><table>
            <caption>Cambios si elegís reemplazar todo</caption>
            <thead><tr><th scope="col">Elementos</th><th scope="col">Nuevos</th><th scope="col">Modificados</th><th scope="col">Se quitarían</th></tr></thead>
            <tbody>{backupPreview.map(row=><tr key={row.label}><th scope="row">{row.label}</th><td>{row.added}</td><td>{row.changed}</td><td>{row.removed}</td></tr>)}</tbody>
          </table></div>}
          {(backupChallenges.length>0||backupPosts.length>0)&&<label>Qué agregar
            <select value={backupSelection} onChange={e=>setBackupSelection(e.target.value)}>
              <option value="">Todos los elementos nuevos</option>
              {backupChallenges.map(item=><option key={item.id} value={"challenge/"+item.id}>{item.name}</option>)}
              {backupPosts.map(item=><option key={item.id} value={"post/"+item.id}>{item.draft?"Borrador":"Post"} · {item.text.trim().slice(0,60)||new Date(item.createdAt).toLocaleDateString("es-AR")}</option>)}
            </select>
          </label>}
          <div className="import-actions">
            <button className="primary" type="button" disabled={backupBusy||cloudBusy||!storageWritable} onClick={()=>void applyBackup("add")}>Agregar desde el respaldo</button>
            <button className="secondary" type="button" disabled={backupBusy||cloudBusy||Boolean(backupSelection)} onClick={()=>void applyBackup("replace")}>Reemplazar todo</button>
            <button className="secondary" type="button" disabled={backupBusy} onClick={()=>{setBackupDraft(null);setBackupError("");}}>Cancelar</button>
          </div>
        </div>}
        {backupError&&<p role="alert">{backupError}</p>}
        <div className="panel import-panel">
          <h2>Historial de respaldos</h2>
          <p>Las últimas cinco copias automáticas se guardan en este navegador.</p>
          {backupHistory.length?backupHistory.map(item=><div className="detail" key={item.id}>
            <span><b>{item.reason}</b><br/><small>{new Date(item.savedAt).toLocaleString("es-AR")}</small></span>
            <div className="import-actions">
              <button className="secondary" type="button" disabled={backupBusy} onClick={()=>reviewCheckpoint(item)}>Revisar copia</button>
              <button className="secondary" type="button" onClick={()=>downloadCheckpoint(item)}>Descargar copia</button>
            </div>
          </div>):<p>Todavía no hay copias automáticas.</p>}
        </div>
        {!storageWritable&&<div className="panel import-panel"><div className="panel-head"><div><h2>Recuperación de emergencia</h2><p>La copia original se conserva aparte. Primero podés descargarla sin alterar nada.</p></div><span className="tag offline">{recoveryRaw===null?"SIN COPIA":"COPIA DISPONIBLE"}</span></div>{recoveryRaw!==null?<><div className="detail"><span>Tamaño de la copia</span><b>{new Blob([recoveryRaw]).size.toLocaleString("es-AR")} bytes</b></div><div className="import-actions"><button className="secondary" onClick={exportRecoveryCopy}>↓ Descargar copia original</button><button className="primary" onClick={restoreRecoveryCopy}>Validar y restaurar copia</button></div><p className="storage-note">La restauración solo se habilita si todos los datos superan las validaciones. Se pide confirmación antes de reemplazar el espacio actual. La copia .recovery no se elimina ni se modifica.</p></>:<p className="storage-note">No se encontró una copia local de emergencia. Si tenés un respaldo JSON anterior, podés importarlo desde el panel de arriba.</p>}</div>}
        <div className="panel import-panel"><div className="panel-head"><div><h2>Sincronización con MyAnimeList</h2><p>Los datos de tu lista se consultan desde tu cuenta.</p></div><span className={error?"tag offline":"tag online"}>{error?"PENDIENTE":"CONECTADA"}</span></div><div className="detail"><span>Usuario</span><b>VonPeco</b></div><div className="detail"><span>Anime cargados</span><b>{stats.total}</b></div><div className="detail"><span>Última sincronización</span><b>{lastSync||"Todavía no sincronizado"}</b></div><button className="secondary" onClick={()=>void loadAnime()} disabled={loading}>{loading?"Sincronizando...":"↻ Sincronizar lista MAL"}</button>{error&&<p className="storage-note" role="alert">No se pudo cargar tu lista de MyAnimeList: {error}</p>}</div>
      </section>:active==="Stats"?<section className="challenge-layout">
        <AnimeStatistics entries={entries} availableEntries={[...entries,...externalEntries]} challenges={challenges} missions={allMissions} criteriaPacks={criteriaPacks} dateOverrides={dateOverrides} loading={loading} error={error}/>
        <div className="stats">{[{label:"ANIME EN TU LISTA",value:stats.total,icon:"▤"},{label:"ANIME ASIGNADOS",value:challengeStats.assignedUnique,icon:"✓"},{label:"MISIONES COMPLETAS",value:challengeStats.missionComplete,icon:"◷"},{label:"MISIONES EN CURSO",value:challengeStats.missionInProgress,icon:"＋"}].map((x,i)=><article className="stat" key={x.label}><div><small>{x.label}</small><span className={"stat-icon c"+i}>{x.icon}</span></div><strong>{x.value}</strong><p>{["Entradas recibidas de MAL","Sin contar reutilizaciones","Todos los requisitos cumplidos","Con anime asignado"][i]}</p></article>)}</div>
        <div className="stats-columns">
          <div className="panel import-panel"><h2>Progreso de misiones</h2><div className="detail"><span>Categorías</span><b>{categories.length}</b></div><div className="detail"><span>Misiones totales</span><b>{missions.length}</b></div><div className="detail"><span>Completas</span><b>{challengeStats.missionComplete}</b></div><div className="detail"><span>En curso</span><b>{challengeStats.missionInProgress}</b></div><div className="detail"><span>Sin asignar</span><b>{challengeStats.missionUnassigned}</b></div><div className="detail"><span>Anime asignados (incluye reutilizados)</span><b>{challengeStats.assignedTotal}</b></div>
            <h3 className="stats-subtitle">Por categoría</h3>{categories.length?categories.map(category=>{const items=missions.filter(m=>m.categoryId===category.id);const done=items.filter(m=>m.requirements.length>0&&m.requirements.every(r=>m.validationResults?.find(v=>v.ruleId===r.id)?.status==="passed")).length;const pct=items.length?Math.round(done/items.length*100):0;return <div className="category-progress" key={category.id}><div><span>{category.name}</span><b>{done}/{items.length}</b></div><div className="progress-track"><span style={{width:pct+"%"}}/></div></div>}):<p className="storage-note">Creá categorías para ver el progreso por área.</p>}
          </div>
          <div className="panel import-panel"><h2>Validaciones</h2><div className="detail"><span>Requisitos totales</span><b>{challengeStats.automatic+challengeStats.manual+challengeStats.mixed}</b></div><div className="detail"><span>Cumplidos</span><b>{challengeStats.passed}</b></div><div className="detail"><span>Pendientes</span><b>{challengeStats.pending}</b></div><div className="detail"><span>No cumplidos</span><b>{challengeStats.failed}</b></div><div className="detail"><span>Automáticos</span><b>{challengeStats.automatic}</b></div><div className="detail"><span>Manuales</span><b>{challengeStats.manual}</b></div><div className="detail"><span>Mixtos</span><b>{challengeStats.mixed}</b></div>
            <h3 className="stats-subtitle">Actividad reciente</h3><div className="activity-filters"><select aria-label="Filtrar actividad por tipo" value={activityTypeFilter} onChange={e=>setActivityTypeFilter(e.target.value)}><option value="all">Todos los tipos</option><option value="mission">Misiones</option><option value="category">Categorías</option><option value="assignment">Asignaciones</option><option value="validation">Validaciones</option><option value="date">Fechas</option><option value="backup">Respaldos</option><option value="official">Estructura oficial</option><option value="template">Plantillas</option><option value="command">Comandos</option><option value="challenge">Desafíos</option></select><select aria-label="Filtrar actividad por misión" value={activityMissionFilter} onChange={e=>setActivityMissionFilter(e.target.value)}><option value="all">Todas las misiones</option>{missions.map(m=><option key={m.id} value={m.id}>{m.title}</option>)}</select><input type="date" aria-label="Desde" value={activityFrom} onChange={e=>setActivityFrom(e.target.value)}/><input type="date" aria-label="Hasta" value={activityTo} onChange={e=>setActivityTo(e.target.value)}/><button className="comment-button" onClick={()=>{setActivityTypeFilter("all");setActivityMissionFilter("all");setActivityFrom("");setActivityTo("");}}>Limpiar filtros</button></div>{challengeStats.activity.length?<div className="activity-feed">{challengeStats.activity.map(item=><div className="activity-item" key={item.id}><span className={"activity-mark "+item.kind}/><div><b>{item.title}</b><p>{item.detail}</p><small>{new Date(item.at).toLocaleString("es-AR")}</small></div></div>)}</div>:<p className="storage-note">Todavía no hay actividad registrada. Al crear misiones, asignar anime o validar requisitos, aparecerá acá.</p>}
          </div>
        </div>
      </section>:active==="Config"?<section className="challenge-layout">
        <div className="panel import-panel"><div className="panel-head"><div><h2>Categorías</h2><p>Las categorías personales se administran desde Challenges. Las oficiales se incorporarán cuando estén publicadas.</p></div><span className="tag">{categories.length} CREADAS</span></div>{categories.length?categories.map(cat=><div className="detail" key={cat.id}><span>{cat.name}</span><b>{missions.filter(m=>m.categoryId===cat.id).length} misiones</b></div>):<p className="storage-note">Todavía no creaste categorías.</p>}<button className="secondary" onClick={()=>setActive("Challenges")}>Administrar categorías y misiones ↗</button></div>
        <div className="panel import-panel"><div className="panel-head"><div><h2>Estructura oficial AWC 2027</h2><p>Importá un paquete oficial verificado cuando se publiquen las categorías y misiones definitivas. No se agregan reglas inventadas.</p></div><span className="tag">LISTA PARA IMPORTAR</span></div><label className="secondary import-file">↑ Importar paquete oficial<input type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void importOfficialPack(file);e.currentTarget.value="";}}/></label><p className="storage-note">El paquete debe usar el formato AWC 2027 oficial. Las categorías oficiales quedan protegidas contra eliminación y cada misión conserva una copia original para restaurarla después de editarla.</p></div>
        <div className="panel import-panel"><div className="panel-head"><div><h2>Biblioteca global de plantillas</h2><p>Reutilizá requisitos en distintas misiones sin tener que configurarlos otra vez.</p></div><span className="tag">{ruleTemplates.length} PLANTILLAS</span></div>{ruleTemplates.length?ruleTemplates.map(t=><div className="detail template-row" key={t.id}><span><b>{t.name}</b><small>{t.rule.mode==="manual"?"Requisito manual":t.rule.mode==="mixed"?"Requisito mixto":"Regla automática"} · {missions.reduce((count,m)=>count+m.requirements.filter(r=>r.templateId===t.id).length,0)} vínculos · {new Date(t.createdAt).toLocaleDateString("es-AR")}</small></span><div className="command-actions"><button onClick={()=>{const name=window.prompt("Nuevo nombre para la plantilla",t.name)?.trim();if(name){setRuleTemplates(old=>old.map(item=>item.id===t.id?{...item,name}:item));addActivity("template","Plantilla renombrada",name);}}}>Renombrar</button><button onClick={()=>setRuleTemplates(old=>[...old,{...t,id:crypto.randomUUID(),name:t.name+" (copia)",rule:JSON.parse(JSON.stringify(t.rule)),createdAt:new Date().toISOString()}])}>Duplicar</button><button onClick={()=>{if(window.confirm("Eliminar esta plantilla? Las reglas vinculadas se conservarán como copias independientes.")){addActivity("template","Plantilla eliminada",t.name);setRuleTemplates(old=>old.filter(x=>x.id!==t.id));setAllMissions(old=>old.map(m=>({...m,requirements:m.requirements.map(rule=>rule.templateId===t.id?({...rule,templateId:undefined}):rule)})));}}}>Eliminar</button></div></div>):<p className="storage-note">Todavía no hay plantillas. Desde una validación de cualquier misión podés guardarla para reutilizarla.</p>}</div>
      </section>:active==="Settings"?<section className="challenge-layout">
        <div className="panel import-panel"><div className="panel-head"><div><h2>Página pública</h2><p>Publicá una copia de solo lectura. No expone tu panel, código de sincronización ni conexión con MAL.</p></div><span className="tag">SOLO LECTURA</span></div><label>Identificador del enlace</label><input value={publicSlugDraft} onChange={e=>setPublicSlugDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g,"-"))} placeholder="vonpeco-challenges"/><button className="primary" disabled={!parseSyncCode(syncCode)||!publicSlugDraft.trim()} onClick={()=>void publishPublicSnapshot()}>Publicar / actualizar</button><p className="storage-note">{publicStatus}</p></div>\n        <div className="panel import-panel"><h2>Preferencias generales</h2><div className="detail"><span>Cuenta conectada</span><b>VonPeco</b></div><div className="detail"><span>Asignación de anime</span><b>Manual</b></div><div className="detail"><span>Guardado actual</span><b>Este navegador</b></div><div className="detail"><span>Modo de uso</span><b>Instalable · sin conexión para datos guardados</b></div><p className="storage-note">MAL solo se consulta para leer tu lista; el AWC no modifica estados, puntajes, episodios ni fechas en tu cuenta. Las fechas editadas en el tracker son locales. Tus misiones, asignaciones, reglas y perfiles se guardan localmente y viajan en los respaldos.</p></div>
        <div className="panel import-panel"><div className="panel-head"><div><h2>Perfiles de comandos</h2><p>Sistema híbrido: comandos globales compartidos y comandos propios de cada perfil.</p></div><span className="tag">{profiles.length} PERFILES</span></div><label>Perfil activo</label><select aria-label="Perfil de comandos activo" value={activeProfileId} onChange={e=>setActiveProfileId(e.target.value)}>{profiles.map(profile=><option key={profile.id} value={profile.id}>{profile.name}</option>)}</select><div className="inline-form"><input value={newProfileName} onChange={e=>setNewProfileName(e.target.value)} placeholder="Nombre de un nuevo perfil"/><button className="primary" onClick={addCommandProfile} disabled={!newProfileName.trim()}>＋ Crear perfil</button></div><div className="profile-list">{profiles.map(profile=><div className="detail" key={profile.id}><span>{profile.name}{profile.id==="general"?" · compartido":""}</span>{profile.id!=="general"&&<div className="command-actions"><button onClick={()=>{const name=window.prompt("Nuevo nombre para el perfil",profile.name)?.trim();if(name){setProfiles(old=>old.map(p=>p.id===profile.id?{...p,name}:p));addActivity("command","Perfil de comandos renombrado",name);}}}>Renombrar</button><button onClick={()=>{if(window.confirm("Eliminar este perfil? Sus comandos se moverán al perfil General.")){setProfiles(old=>old.filter(p=>p.id!==profile.id));setCommands(old=>old.map(c=>c.profileId===profile.id?{...c,profileId:"general"}:c));addActivity("command","Perfil de comandos eliminado",profile.name);if(activeProfileId===profile.id)setActiveProfileId("general");}}}>Eliminar</button></div>}</div>)}</div></div>
        <div className="panel import-panel"><div className="panel-head"><div><h2>Comandos personalizados</h2><p>Creá, editá, duplicá, organizá y exportá tus accesos rápidos.</p></div><span className="tag">{commands.length} COMANDOS</span></div><div className="import-actions"><button className="primary" onClick={()=>{setEditingCommandId(null);setCommandNameDraft("");setCommandTextDraft("");setCommandActionDraft("navigate");setCommandScopeDraft("profile");setShowCommandForm(v=>!v);}}>＋ Nuevo comando</button><button className="secondary" onClick={exportCommands}>↓ Exportar comandos</button><label className="secondary import-file">↑ Importar comandos<input type="file" accept="application/json,.json" onChange={e=>{const file=e.target.files?.[0];if(file)void importCommands(file);e.currentTarget.value="";}}/></label></div>
          {showCommandForm&&<div className="form-panel"><h3>{editingCommandId?"Editar comando":"Crear comando"}</h3><label>Nombre</label><input value={commandNameDraft} onChange={e=>setCommandNameDraft(e.target.value)} placeholder="Ej. Abrir misiones"/><label>Acción</label><select aria-label="Acción del comando" value={commandActionDraft} onChange={e=>setCommandActionDraft(e.target.value as CommandAction)}><option value="navigate">Ir a una sección</option><option value="sync">Actualizar datos desde MAL (solo lectura)</option><option value="cloud-sync">Sincronizar nube</option><option value="new-mission">Crear misión</option><option value="new-category">Crear categoría</option><option value="backup">Abrir respaldos</option><option value="copy-text">Copiar texto personalizado</option></select>{commandActionDraft==="copy-text"&&<><label>Texto para copiar</label><textarea value={commandTextDraft} onChange={e=>setCommandTextDraft(e.target.value)} placeholder="Escribí el texto que querés copiar al ejecutar el comando"/></>}{commandActionDraft==="navigate"&&<><label>Destino</label><select aria-label="Destino del comando" value={commandTargetDraft} onChange={e=>setCommandTargetDraft(e.target.value as Section)}>{sections.map(section=><option key={section.name} value={section.name}>{section.name}</option>)}</select></>}<label>Disponibilidad</label><select aria-label="Disponibilidad del comando" value={commandScopeDraft} onChange={e=>setCommandScopeDraft(e.target.value as "global"|"profile")}><option value="global">Global · todos los perfiles</option><option value="profile">Solo perfil activo</option></select><div className="form-actions"><button className="secondary" onClick={()=>{setShowCommandForm(false);setEditingCommandId(null);}}>Cancelar</button><button className="primary" onClick={saveCommandDraft} disabled={!commandNameDraft.trim()}>Guardar comando</button></div></div>}
          <div className="command-list">{commands.map(command=><div className="command-row" key={command.id}><div><b>{command.name}</b><small>{command.scope==="global"?"Global":profiles.find(p=>p.id===command.profileId)?.name??"Perfil"} · {command.action==="navigate"?"Ir a "+command.target:command.action==="sync"?"Actualizar MAL · solo lectura":command.action==="cloud-sync"?"Sincronizar nube":command.action==="new-mission"?"Crear misión":command.action==="new-category"?"Crear categoría":"Respaldos"}</small></div><div className="command-actions"><button onClick={()=>setCommands(old=>old.map(c=>c.id===command.id?{...c,favorite:!c.favorite}:c))}>{command.favorite?"★":"☆"}</button><button onClick={()=>startEditCommand(command)}>Editar</button><button onClick={()=>duplicateCommand(command)}>Duplicar</button><button onClick={()=>{if(window.confirm("Eliminar este comando?")){addActivity("command","Comando eliminado",command.name);setCommands(old=>old.filter(c=>c.id!==command.id));}}}>Eliminar</button></div></div>)}</div>
          <p className="storage-note">Los comandos globales aparecen en todos los perfiles. Los comandos de perfil solo aparecen cuando ese perfil está activo. Los favoritos se muestran en la barra flotante móvil.</p>
        </div>
        <div className="panel import-panel"><div className="panel-head"><div><h2>Sincronización cifrada entre dispositivos</h2><p>Tu espacio se cifra en este dispositivo con AES-GCM antes de enviarse. El servidor solo almacena datos cifrados.</p></div><span className="tag">AES-GCM</span></div><label>Código privado de sincronización</label><input value={syncCodeDraft} onChange={e=>setSyncCodeDraft(e.target.value)} placeholder="ID.secreto · pegá tu código en otro dispositivo"/><div className="import-actions"><button className="primary" onClick={()=>{const code=createSyncCode();setSyncCodeDraft(code);setSyncCode(code);setCloudVersion(0);setCloudStatus("Código creado. Preparando primera sincronización.");}}>Generar código nuevo</button><button className="secondary" onClick={()=>{if(!parseSyncCode(syncCodeDraft)){setNotice("El código de sincronización no tiene un formato válido.");return;}if(syncCodeDraft.trim()!==syncCode)setCloudVersion(0);setSyncCode(syncCodeDraft.trim());setCloudStatus("Código guardado. Sincronizando...");}}>Guardar código</button><button className="secondary" disabled={!syncCode} onClick={()=>{if(navigator.clipboard?.writeText)void navigator.clipboard.writeText(syncCode).then(()=>setNotice("Código de sincronización copiado."));}}>Copiar código</button><button className="secondary" disabled={!syncCode||cloudBusy} onClick={()=>void syncCloud()}>{cloudBusy?"Sincronizando...":"Sincronizar ahora"}</button><button className="secondary" disabled={!syncCode||cloudBusy} onClick={()=>{if(window.confirm("Desvincular este dispositivo? No se borrará la copia cifrada de la nube.")){setSyncCode("");setSyncCodeDraft("");setCloudVersion(0);setLastSyncedSnapshot("");setCloudConflict(null);setCloudStatus("Este dispositivo está desvinculado.");}}}>Desvincular</button></div><div className="cloud-status"><b>{cloudStatus}</b>{cloudVersion>0&&<small>Última versión conocida: {cloudVersion}</small>}</div>{cloudConflict&&<div className="cloud-conflict"><b>Hay dos versiones diferentes</b><p>La nube tiene la versión {cloudConflict.version}. Elegí si querés reemplazar este dispositivo con la copia remota o subir este dispositivo sobre la versión remota.</p><div className="form-actions"><button className="secondary" disabled={cloudBusy} onClick={()=>void resolveCloudConflict("remote")}>Usar versión de la nube</button><button className="primary" disabled={cloudBusy} onClick={()=>{if(window.confirm("Esto reemplazará la versión de la nube con los datos de este dispositivo. Continuar?"))void resolveCloudConflict("local");}}>Conservar este dispositivo</button></div></div>}<p className="storage-note">El código contiene la clave privada: guardalo en un lugar seguro y compartilo solo con tus dispositivos. La sincronización automática se intenta al abrir la app. El servidor de staging usa su propia base D1. Este entorno no modifica el Worker MAL ni la lista de MyAnimeList.</p></div>
      </section>:active==="Challenges"?<section className="challenge-layout">
        {!challengeDetailOpen&&<div className="panel import-panel challenge-manager"><div className="panel-head"><div><h2>Mis desafíos</h2><p>Ediciones independientes, con progreso y reglas propias.</p><label>Importar challenge histórico (BBCode)<input type="file" accept=".txt,.md" onChange={e=>{const file=e.target.files?.[0];if(file)void importHistoricalAwc(file);e.target.value="";}}/></label></div><button className="primary" onClick={()=>setShowChallengeForm(v=>!v)}>＋ Nuevo desafío</button></div><div className="mission-filters"><button className={challengeTab==="active"?"active-view":"view-choice"} onClick={()=>setChallengeTab("active")}>Activos ({activeChallenges.length})</button><button className={challengeTab==="archived"?"active-view":"view-choice"} onClick={()=>setChallengeTab("archived")}>Archivados e historial ({archivedChallenges.length})</button></div>
        {challenges.length>1&&<details className="challenge-order">
          <summary>Orden de los challenges</summary>
          <p>Este orden se usa en el panel y al actualizar la página pública.</p>
          <ol aria-label="Orden de los challenges">
            {challenges.map((challenge,index)=><li className="detail" key={challenge.id}>
              <span>{challenge.name}</span>
              <div className="command-actions">
                <button type="button" className="secondary" disabled={index===0} aria-label={"Subir "+challenge.name} onClick={()=>moveChallenge(challenge.id,-1)}>↑</button>
                <button type="button" className="secondary" disabled={index===challenges.length-1} aria-label={"Bajar "+challenge.name} onClick={()=>moveChallenge(challenge.id,1)}>↓</button>
              </div>
            </li>)}
          </ol>
        </details>}
        {showChallengeForm&&<div className="form-panel"><h3>Crear desafío</h3><label>Nombre</label><input value={challengeNameDraft} onChange={e=>setChallengeNameDraft(e.target.value)} placeholder="Ej. Anime Challenge 2028"/><label>Tipo</label><select value={challengeKindDraft} onChange={e=>setChallengeKindDraft(e.target.value as "annual"|"permanent")}><option value="annual">Anual</option><option value="permanent">Permanente</option></select>{challengeKindDraft==="annual"&&<><label>Año</label><input type="number" min="1900" max="2200" value={challengeYearDraft} onChange={e=>setChallengeYearDraft(e.target.value)}/></>}<div className="form-actions"><button className="secondary" onClick={()=>setShowChallengeForm(false)}>Cancelar</button><button className="primary" onClick={createChallenge} disabled={!challengeNameDraft.trim()}>Crear desafío</button></div></div>}{challengeTab==="active"?<div className="profile-list">{activeChallenges.map(challenge=>{const items=allMissions.filter(item=>item.challengeId===challenge.id);const complete=items.filter(isMissionComplete).length;return <div className="detail challenge-row" key={challenge.id}><span><b>{challenge.name}</b><small>{challenge.kind==="annual"?"Anual · "+challenge.year:"Permanente"} · {items.length} misiones · {complete} completas</small></span><label>Reutilización <select aria-label={"Política de reutilización de "+challenge.name} value={challenge.reusePolicy?.mode??"unrestricted"} onChange={e=>{const mode=e.target.value as "unrestricted"|"unique_per_challenge"|"same_category_only";setChallenges(old=>old.map(item=>item.id===challenge.id?{...item,reusePolicy:{mode},updatedAt:new Date().toISOString()}:item));}}><option value="unrestricted">Permitida</option><option value="same_category_only">Solo misma categoría</option><option value="unique_per_challenge">No reutilizar</option></select></label><div className="command-actions"><button className={activeChallengeId===challenge.id?"active-view":"view-choice"} onClick={()=>selectChallenge(challenge.id)}>{activeChallengeId===challenge.id?"Abierto":"Abrir"}</button><button className="secondary" onClick={()=>renameChallenge(challenge.id)}>Renombrar</button><button onClick={()=>archiveCurrentChallenge(challenge.id)}>Archivar</button></div></div>})}</div>:<div className="profile-list">{archivedChallenges.length?archivedChallenges.map(challenge=>{const items=allMissions.filter(item=>item.challengeId===challenge.id);const complete=items.filter(isMissionComplete).length;return <div className="detail challenge-row" key={challenge.id}><span><b>{challenge.name}</b><small>{challenge.status==="completed"?"Completado":challenge.status==="abandoned"?"Abandonado":"Archivado"} · {items.length} misiones · {complete} completas</small></span><button className="secondary" onClick={()=>renameChallenge(challenge.id)}>Renombrar</button><button className="secondary" onClick={()=>setHistoricalView(historicalView===challenge.id?null:challenge.id)}>Ver historial</button><button className="secondary" onClick={()=>unarchiveChallenge(challenge.id)}>Restaurar</button></div>}):<p className="storage-note">Todavía no hay desafíos archivados.</p>}</div>}</div>}
        {((!challengeDetailOpen&&historicalView&&challengeTab==="archived")||(challengeDetailOpen&&criteriaPacks.some(p=>p.challengeId===activeChallengeId&&p.source==="historical_bbcode")))&&<div className="panel"><h2>{challenges.find(c=>c.id===(challengeDetailOpen?activeChallengeId:historicalView))?.name}</h2>{criteriaPacks.filter(p=>p.challengeId===(challengeDetailOpen?activeChallengeId:historicalView)).map(p=><div key={p.id}>{[...new Set(p.criteria.map(c=>c.group))].map(group=><details key={group} className="detail criteria-saved-item" style={{display:"block",width:"100%"}}><summary><b>{group}</b><small>{p.criteria.filter(c=>c.group===group).length} consignas</small></summary><div className="criteria-filtered-list">{p.criteria.filter(c=>c.group===group).map(c=><div key={c.id} className="detail criteria-edit-row criteria-saved-row"><span className="criteria-number">{c.id.split("-").pop()}</span><div className="criteria-edit-main" style={{display:"grid",gridTemplateColumns:"110px minmax(0,1fr)",gap:14,alignItems:"start",width:"100%",minWidth:0}}><div className="criteria-card-posters" style={{width:110,maxWidth:110,minWidth:0}}>{c.assignedAnimeIds.map(id=>{const anime=[...entries,...externalEntries].find(e=>e.node?.id===id&&e.node?.main_picture?.medium);return anime?.node?.main_picture?.medium?<img key={id} src={anime.node.main_picture.medium} alt={anime.node.title} style={{display:"block",width:110,maxWidth:"100%",height:165,objectFit:"cover",borderRadius:6}}/>:<span key={id}>MAL #{id}</span>})}</div><div className="criteria-card-copy" style={{minWidth:0,width:"100%"}}><input aria-label="Consigna" value={c.title.replace(/^\(\d+\)\s*/,"")} readOnly/><input aria-label="Grupo" value={c.group} readOnly/><label>Anime asignados</label><div className="criteria-anime-selected">{c.assignedAnimeIds.map(id=><span key={id}><b>{[...entries,...externalEntries].find(e=>e.node?.id===id)?.node?.title??"MAL #"+id}</b></span>)}</div><input aria-label="IDs MAL" value={c.assignedAnimeIds.join(", ")} readOnly/><input aria-label="Estado" value={c.status==="completed"?"Completada":c.status} readOnly/><textarea aria-label="Fechas y evidencias" value={c.notes.replace(/\[\/?color(?:=[^\]]*)?\]/gi,"")} readOnly/><details><summary>Ver texto original</summary><pre>{c.sourceText}</pre></details></div></div></div>)}</div></details>)}</div>)}</div>}
        {challengeDetailOpen&&<><div className="challenge-detail-nav"><button type="button" className="secondary" onClick={()=>setChallengeDetailOpen(false)}>← Todos los desafíos</button><span>{activeChallenge?.name??"Desafío"}</span></div>
        {activeChallenge?.id==="90s-decade"&&challengeTab==="active"&&<div className="panel import-panel criteria-pack-panel">
          <div className="panel-head"><div><h2>90's Decade</h2><p>Tres paquetes independientes. Cada dificultad tiene sus propias consignas, asignaciones y progreso.</p></div><span className="tag online">{criteriaPacks.filter(pack=>pack.challengeId===activeChallengeId).length} paquetes</span></div>
          <div className="criteria-general-rules"><h3>Reglas generales</h3><ul>
            <li>Solo anime que haya comenzado a emitirse entre 1990 y 1999.</li>
            <li>Duración total mínima: 15 minutos. Se permite cualquier formato.</li>
            <li>Un mismo anime no puede repetirse en ninguna otra consigna ni dificultad.</li>
            <li>No hay segunda vuelta ni modalidad x2.</li>
            <li>La fecha de inicio del challenge es el día de publicación. Hay que registrar las fechas de inicio y finalización de cada anime.</li>
            <li>Se pueden usar series que sigan en emisión, pero deben estar terminadas para entregar el challenge.</li>
            <li>Las series ya completadas solo se permiten en Easy, en la primera participación.</li>
            <li>Easy permite series que se hayan empezado antes de la fecha de inicio del challenge.</li>
          </ul></div>
          <div className="criteria-difficulty-tabs" role="group" aria-label="Paquete por dificultad">
            {([{id:"easy",label:"Easy",count:15},{id:"medium",label:"Medium",count:25},{id:"hard",label:"Hard",count:35}] as const).map(level=><button type="button" key={level.id} className={criteriaDifficultyDraft===level.id?"active-view":"view-choice"} onClick={()=>{setCriteriaDifficultyDraft(level.id);}}><b>{level.label}</b><small>{level.count} series</small></button>)}
          </div>
          <div className="criteria-saved-list"><h3>Paquete guardado · {criteriaDifficultyDraft==="easy"?"Easy":criteriaDifficultyDraft==="medium"?"Medium":"Hard"}</h3>
            {criteriaPacks.filter(pack=>pack.challengeId===activeChallengeId&&pack.criteria.some(item=>item.difficulty.includes(criteriaDifficultyDraft))).length?criteriaPacks.filter(pack=>pack.challengeId===activeChallengeId&&pack.criteria.some(item=>item.difficulty.includes(criteriaDifficultyDraft))).map(pack=>{const current=pack.criteria.filter(item=>!item.retired);const completed=current.filter(item=>item.status==="completed").length;const inProgress=current.filter(item=>item.status==="in_progress").length;const pending=current.filter(item=>item.status==="pending_validation").length;const notStarted=current.filter(item=>item.status==="not_started").length;const progress=current.length?Math.round(completed/current.length*100):0;const groups=[...new Set(current.map(item=>item.group.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b));const packFilters=criteriaFiltersByPack[pack.id]??{difficulty:"all" as const,group:"all",status:"all" as const,search:""};const searchTerm=packFilters.search.trim().toLocaleLowerCase();const visible=current.filter(item=>(packFilters.difficulty==="all"||item.difficulty.includes(packFilters.difficulty))&&(packFilters.group==="all"||item.group===packFilters.group)&&(packFilters.status==="all"||item.status===packFilters.status)&&(!searchTerm||[item.title,item.group,item.notes??"",item.sourceText??""].some(value=>value.toLocaleLowerCase().includes(searchTerm))));return <details open className="detail criteria-saved-item" key={pack.id}><summary><b>{pack.title}</b><small>{current.length} consignas · {completed} completadas · {progress}%</small></summary><div className="criteria-pack-actions"><button className="comment-button danger" onClick={()=>deleteCriteriaPack(pack.id)}>Eliminar paquete</button></div><p className="storage-note">Texto original conservado debajo. Podés corregir el título, agrupar y actualizar el estado de cada consigna.</p><div className="criteria-progress-panel"><div className="criteria-progress-heading"><b>Progreso del paquete</b><strong>{progress}%</strong></div><div className="criteria-progress-track"><span style={{width:progress+"%"}}/></div><div className="criteria-progress-stats"><div><strong>{current.length}</strong><small>Total</small></div><div><strong>{completed}</strong><small>Completadas</small></div><div><strong>{inProgress}</strong><small>En progreso</small></div><div><strong>{pending}</strong><small>Pendientes</small></div><div><strong>{notStarted}</strong><small>Sin empezar</small></div></div><div className="criteria-progress-filters"><label>Buscar<input type="search" value={packFilters.search} onChange={e=>setCriteriaFiltersByPack(old=>({...old,[pack.id]:{...(old[pack.id]??{difficulty:"all",group:"all",status:"all",search:""}),search:e.target.value}}))} placeholder="Título, grupo o texto"/></label><label>Dificultad<select value={packFilters.difficulty} onChange={e=>setCriteriaFiltersByPack(old=>({...old,[pack.id]:{...(old[pack.id]??{difficulty:"all",group:"all",status:"all",search:""}),difficulty:e.target.value as typeof packFilters.difficulty}}))}><option value="all">Todas</option><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option></select></label><label>Grupo<select value={packFilters.group} onChange={e=>setCriteriaFiltersByPack(old=>({...old,[pack.id]:{...(old[pack.id]??{difficulty:"all",group:"all",status:"all"}),group:e.target.value}}))}><option value="all">Todos</option>{groups.map(group=><option key={group} value={group}>{group}</option>)}</select></label><label>Estado<select value={packFilters.status} onChange={e=>setCriteriaFiltersByPack(old=>({...old,[pack.id]:{...(old[pack.id]??{difficulty:"all",group:"all",status:"all"}),status:e.target.value as typeof packFilters.status}}))}><option value="all">Todos</option><option value="not_started">Sin empezar</option><option value="in_progress">En progreso</option><option value="completed">Completadas</option><option value="pending_validation">Pendientes de validar</option></select></label><button className="secondary" onClick={()=>setCriteriaFiltersByPack(old=>({...old,[pack.id]:{difficulty:"all",group:"all",status:"all",search:""}}))}>Limpiar filtros</button></div><p className="storage-note">Mostrando {visible.length} de {current.length} consignas activas.</p></div><details><summary>Ver texto original</summary><pre>{pack.originalText}</pre></details><div className="criteria-filtered-list">{visible.map((criterion,index)=><div className="detail criteria-edit-row criteria-saved-row" key={criterion.id}><span className="criteria-number">{index+1}</span><div className="criteria-row-order"><button type="button" className="comment-button" aria-label="Mover consigna hacia arriba" title="Mover arriba" onClick={()=>moveSavedCriterion(pack.id,criterion.id,-1)} disabled={current.findIndex(item=>item.id===criterion.id)===0}>↑</button><button type="button" className="comment-button" aria-label="Mover consigna hacia abajo" title="Mover abajo" onClick={()=>moveSavedCriterion(pack.id,criterion.id,1)} disabled={current.findIndex(item=>item.id===criterion.id)===current.length-1}>↓</button></div>{criterion.retired?<><span>{criterion.title}</span><small>Retirada · historial conservado</small></>:<div className="criteria-edit-main"><div className="criteria-card-posters">{criterion.assignedAnimeIds.map(id=>{const anime=[...entries,...externalEntries].find(entry=>entry.node?.id===id);return anime?.node?.main_picture?.medium?<img key={id} src={anime.node.main_picture.medium} alt={anime.node.title}/>:<span key={id}>MAL #{id}</span>})}</div><div className="criteria-card-copy"><input aria-label={"Editar consigna "+(index+1)} value={criterion.title} onChange={e=>updateSavedCriterion(pack.id,criterion.id,{title:e.target.value})}/><input aria-label={"Grupo de consigna "+(index+1)} value={criterion.group} onChange={e=>updateSavedCriterion(pack.id,criterion.id,{group:e.target.value})} placeholder="Grupo"/>{criterion.id.startsWith("custom-")&&<textarea aria-label={"Instrucciones de consigna "+(index+1)} value={criterion.manualInstructions??""} onChange={e=>updateSavedCriterion(pack.id,criterion.id,{manualInstructions:e.target.value})} placeholder="Instrucciones o condiciones (opcional)"/>}<div className="criteria-anime-picker">
  <div className="criteria-anime-picker-heading"><label>Anime asignados</label><button type="button" className="secondary" onClick={()=>{const key=pack.id+":"+criterion.id;setCriteriaAnimePickerOpen(criteriaAnimePickerOpen===key?null:key);setCriteriaAnimeSearch(old=>({...old,[key]:old[key]??""}));}}>{criteriaAnimePickerOpen===pack.id+":"+criterion.id?"Cerrar selector":"＋ Elegir de mi lista MAL"}</button></div>
  <div className="criteria-anime-selected">{criterion.assignedAnimeIds.length?criterion.assignedAnimeIds.map(id=>{const anime=[...entries,...externalEntries].find(entry=>entry.node?.id===id);return <span className="criteria-anime-selected-item" key={id}><b>{anime?.node?.title??"MAL #"+id}</b><button type="button" aria-label={"Quitar "+(anime?.node?.title??id)} onClick={()=>toggleCriterionAnime(pack.id,criterion.id,id)}>×</button></span>}):<small>Todavía no hay anime asignados.</small>}</div>
  {criteriaAnimePickerOpen===pack.id+":"+criterion.id&&<div className="criteria-anime-picker-body">
    <input aria-label="Buscar anime en mi lista MAL" value={criteriaAnimeSearch[pack.id+":"+criterion.id]??""} onChange={e=>setCriteriaAnimeSearch(old=>({...old,[pack.id+":"+criterion.id]:e.target.value}))} placeholder="Buscar por título o ID MAL"/>
    {!entries.length&&!externalEntries.length?<p className="storage-note">Todavía no hay una lista MAL cargada. Sincronizá tu lista desde la sección Importar.</p>:<div className="criteria-anime-results">{criteriaAnimeOptions(criteriaAnimeSearch[pack.id+":"+criterion.id]??"").map(entry=>{const anime=entry.node!;const checked=criterion.assignedAnimeIds.includes(anime.id);return <div key={anime.id}><label className={checked?"criteria-anime-option selected":"criteria-anime-option"}><input type="checkbox" checked={checked} onChange={()=>toggleCriterionAnime(pack.id,criterion.id,anime.id)}/>{anime.main_picture?.medium&&<img src={anime.main_picture.medium} alt=""/>}<span><b>{anime.title}</b><small>MAL #{anime.id} · {entry.list_status?.status??"sin estado"}</small></span></label><button type="button" className="secondary" disabled={checked||criterion.candidateAnimeIds?.includes(anime.id)}
      aria-label={"Guardar candidato "+anime.title} onClick={()=>addCriterionCandidate(pack.id,criterion.id,anime.id)}>Guardar candidato</button></div>})}{criteriaAnimeOptions(criteriaAnimeSearch[pack.id+":"+criterion.id]??"").length===0&&<small>No encontré coincidencias.</small>}</div>}
    <small>Podés asignar varios títulos. La selección se guarda con la consigna y se usa en la validación automática.</small>
  </div>}
  <label className="criteria-assignment-manual">O agregar IDs manualmente<input aria-label={"IDs MAL asignados a consigna "+(index+1)} value={criterion.assignedAnimeIds.join(", ")} onChange={e=>setCriterionAnimeIdsManually(pack.id,criterion.id,e.target.value)} placeholder="Ej. 30, 199, 5114"/></label>
  <details className="criteria-candidates">
    <summary>Candidatos ({criterion.candidateAnimeIds?.length??0})</summary>
    <small>Elegí cuáles asignar cuando quieras que cuenten para la consigna.</small>
    <div className="criteria-anime-selected">
      {(criterion.candidateAnimeIds??[]).map(id=>{
        const title=animeById(id)?.title??"MAL #"+id;
        return <span key={id} className="criteria-anime-selected-item"><b>{title}</b>
          <button type="button" aria-label={"Asignar "+title} onClick={()=>toggleCriterionAnime(pack.id,criterion.id,id)}>Asignar</button>
          <button type="button" aria-label={"Quitar candidato "+title} onClick={()=>updateSavedCriterion(pack.id,criterion.id,{candidateAnimeIds:criterion.candidateAnimeIds?.filter(candidate=>candidate!==id)})}>×</button>
        </span>;
      })}
    </div>
    <form className="criteria-assignment-manual" onSubmit={event=>{
      event.preventDefault();
      const form=event.currentTarget;
      addCriterionCandidate(pack.id,criterion.id,Number(new FormData(form).get("candidate")));
      form.reset();
    }}>
      <label>ID MAL del candidato<input aria-label={"ID MAL del candidato para "+criterion.title} name="candidate" type="number" min="1" step="1" required/></label>
      <button type="submit" className="secondary">Guardar candidato</button>
    </form>
  </details>
</div><select aria-label={"Estado de consigna "+(index+1)} value={criterion.status} onChange={e=>updateSavedCriterion(pack.id,criterion.id,{status:e.target.value as CriteriaPack["criteria"][number]["status"]})}><option value="not_started">Sin empezar</option><option value="in_progress">En progreso</option><option value="completed">Completada</option><option value="pending_validation">Pendiente de validar</option></select><input aria-label={"Notas de consigna "+(index+1)} value={criterion.notes} onChange={e=>updateSavedCriterion(pack.id,criterion.id,{notes:e.target.value})} placeholder="Notas"/><button type="button" className="comment-button danger" onClick={()=>retireSavedCriterion(pack.id,criterion.id)}>Retirar consigna</button><CriterionSettingsEditor criterion={criterion} onChange={patch=>updateSavedCriterion(pack.id,criterion.id,patch)}/>{criterion.validationMode!=="manual"&&<div className="criteria-validation-actions"><button className="secondary" onClick={()=>evaluateSavedCriterion(pack.id,criterion.id)} disabled={loading}>Comprobar con MAL</button>{criterion.validationMode==="mixed"&&(criterion.validationResult?.manualConfirmed||criterion.validationResult?.message?.includes("Falta la confirmación manual"))&&<button className="secondary" onClick={()=>evaluateSavedCriterion(pack.id,criterion.id,!(criterion.validationResult?.manualConfirmed??false))}>{criterion.validationResult?.manualConfirmed?"Reabrir revisión manual":"Confirmar revisión manual"}</button>}{criterion.validationResult&&<small className={"criteria-result "+criterion.validationResult.status}>{criterion.validationResult.status==="passed"?"Cumplida":criterion.validationResult.status==="failed"?"No cumple":criterion.validationResult.status==="pending"?"Pendiente":"Revisar"} · {criterion.validationResult.message}</small>}</div>}{criterion.validationMode==="manual"&&<div className="criteria-validation-actions"><button className="secondary" onClick={()=>confirmManualCriterion(pack.id,criterion.id)}>{criterion.validationResult?.manualConfirmed?"Reabrir validación manual":"Confirmar validación manual"}</button></div>}{criterion.validationMode!=="automatic"&&criterion.manualInstructions&&<small className="storage-note">{criterion.manualInstructions}</small>}</div></div>}</div>)}</div>{pack.criteria.some(item=>item.retired)&&<details className="criteria-retired-history"><summary>Historial · {pack.criteria.filter(item=>item.retired).length} consignas retiradas</summary>{pack.criteria.filter(item=>item.retired).map(item=><div className="criteria-retired-row" key={item.id}><span><b>{item.title}</b><small>{item.assignedAnimeIds.length} anime asignados · {item.status}</small></span><button type="button" className="secondary" onClick={()=>updateSavedCriterion(pack.id,item.id,{retired:false})}>Restaurar</button></div>)}</details>}</details>}):<p className="storage-note">Todavía no hay paquetes importados. La lista oficial no se completa automáticamente.</p>}
          {criteriaDifficultyDraft==="easy"&&(()=>{const imported=[{criterionId:1,animeId:633},{criterionId:2,animeId:160},{criterionId:3,animeId:43},{criterionId:4,animeId:164},{criterionId:5,animeId:404},{criterionId:6,animeId:207},{criterionId:32,animeId:666},{criterionId:33,animeId:33},{criterionId:34,animeId:1674},{criterionId:37,animeId:81},{criterionId:38,animeId:975},{criterionId:46,animeId:1777},{criterionId:47,animeId:320},{criterionId:48,animeId:155},{criterionId:50,animeId:201}];const pack=criteriaPacks.find(item=>item.challengeId===activeChallengeId&&item.title==="90's Decade — Easy");const loaded=imported.every(item=>pack?.criteria.some(criterion=>criterion.id==="90s-"+item.criterionId&&criterion.assignedAnimeIds.includes(item.animeId)&&criterion.status==="completed"));return <div className="criteria-pack-actions"><button type="button" className="secondary" onClick={importCompletedNinetiesEasy} disabled={loaded}>{loaded?"✓ Easy ya cargado (15/15)":"＋ Cargar mis 15 Easy completados"}</button><small>{loaded?"Las 15 consignas y sus anime ya están guardados. No hace falta volver a cargarlos.":"Importa tus 15 consignas y sus IDs de MAL. No modifica tu Anime List."}</small></div>})()}
          <p className="storage-note">Estás editando el paquete <b>90's Decade — {criteriaDifficultyDraft==="easy"?"Easy":criteriaDifficultyDraft==="medium"?"Medium":"Hard"}</b>. Los anime asignados a otro paquete quedan bloqueados para evitar repeticiones.</p>
          {(()=>{const level=NINETIES_DIFFICULTIES.find(item=>item.id===criteriaDifficultyDraft)!;const pack=criteriaPacks.find(item=>item.challengeId===activeChallengeId&&item.title==="90's Decade — "+level.label);const selected=new Set((pack?.criteria??[]).map(item=>Number(item.id.replace("90s-",""))));return <div className="official-criteria-selector">
            <div className="criteria-progress-heading"><b>Elegí las consignas para {level.label}</b><strong>{selected.size} / {level.target}</strong></div>
            <div className="criteria-progress-track"><span style={{width:Math.min(100,selected.size/level.target*100)+"%"}}/></div>
            <p className="storage-note">Podés elegir cualquiera de las 51 consignas. Cada dificultad guarda su propia selección y progreso.</p>
            <div className="official-criteria-list">{NINETIES_CRITERIA.map(item=><label className={selected.has(item.id)?"official-criterion selected":"official-criterion"} key={item.id}>
              <input type="checkbox" checked={selected.has(item.id)} onChange={()=>toggleOfficialCriterion(item.id)} disabled={!selected.has(item.id)&&selected.size>=level.target}/>
              <span className="official-criterion-number">{item.id}</span><span className="official-criterion-copy"><b>{item.title}</b>{item.detail&&<small>{item.detail}</small>}</span>
            </label>)}</div>
            {selected.size===level.target&&<p className="storage-note">Meta de {level.target} consignas alcanzada.</p>}
          </div>})()}
          <div className="criteria-pack-actions"><button type="button" className="secondary" onClick={()=>setShowCustomCriterionForm(value=>!value)}>{showCustomCriterionForm?"Cerrar":"＋ Agregar consigna personalizada"}</button></div>
          {showCustomCriterionForm&&<div className="form-panel"><h3>Nueva consigna · {criteriaDifficultyDraft==="easy"?"Easy":criteriaDifficultyDraft==="medium"?"Medium":"Hard"}</h3><label>Título</label><input value={customCriterionTitle} onChange={e=>setCustomCriterionTitle(e.target.value)} placeholder="Escribí la consigna"/><label>Grupo (opcional)</label><input value={customCriterionGroup} onChange={e=>setCustomCriterionGroup(e.target.value)} placeholder="Ej. Formato, estudio, temática"/><label>Instrucciones (opcional)</label><textarea rows={2} value={customCriterionInstructions} onChange={e=>setCustomCriterionInstructions(e.target.value)} placeholder="Detalles o condiciones para cumplirla"/><div className="form-actions"><button type="button" className="secondary" onClick={()=>setShowCustomCriterionForm(false)}>Cancelar</button><button type="button" className="primary" onClick={addCustomCriterion} disabled={!customCriterionTitle.trim()}>Guardar consigna</button></div><small>Después podés asignarle anime desde MAL, elegir el estado y configurar la validación.</small></div>}
          
          </div>
        </div>}
        {activeChallenge?.status==="active"&&challengeTab==="active"&&<><div className="challenge-toolbar"><div><h2>{activeChallenge.name}</h2><p>{activeChallenge.kind==="annual"?"Desafío anual "+activeChallenge.year:"Desafío permanente"} · Organizá tus misiones. Las asignaciones son manuales y MAL se consulta en modo de solo lectura.</p></div><div className="toolbar-actions"><button className="secondary" onClick={()=>setShowCategoryForm(v=>!v)}>＋ Categoría</button><button className="primary" onClick={()=>setShowMissionForm(v=>!v)} disabled={!categories.length}>＋ Nueva misión</button></div></div>
        <div className="mission-filters"><input value={missionSearch} onChange={e=>setMissionSearch(e.target.value)} placeholder="Buscar misión, anime o MAL ID"/><select aria-label="Filtrar misiones por categoría" value={missionCategoryFilter} onChange={e=>setMissionCategoryFilter(e.target.value)}><option value="all">Todas las categorías</option>{categories.map(category=><option key={category.id} value={category.id}>{category.name}</option>)}</select><select aria-label="Filtrar misiones por estado" value={missionStatusFilter} onChange={e=>setMissionStatusFilter(e.target.value)}><option value="all">Todos los estados</option><option value="unassigned">Sin asignar</option><option value="in_progress">En progreso</option><option value="completed">Completadas</option></select><div><button className={missionViewMode==="cards"?"active-view":"view-choice"} onClick={()=>setMissionViewMode("cards")}>Tarjetas</button><button className={missionViewMode==="list"?"active-view":"view-choice"} onClick={()=>setMissionViewMode("list")}>Lista</button></div></div>
        {showCategoryForm&&<div className="form-panel"><h3>Nueva categoría personalizada</h3><div className="inline-form"><input value={categoryName} onChange={e=>setCategoryName(e.target.value)} placeholder="Nombre de la categoría" onKeyDown={e=>e.key==="Enter"&&addCategory()}/><button className="primary" onClick={addCategory}>Crear categoría</button></div><p>Las categorías oficiales no se modifican ni se inventan. Esta categoría será personal.</p></div>}
        {showMissionForm&&<div className="form-panel"><h3>Crear misión</h3><label>Título</label><input value={missionTitle} onChange={e=>setMissionTitle(e.target.value)} placeholder="Ej. Ver un anime de..." /><label>Descripción</label><textarea value={missionDescription} onChange={e=>setMissionDescription(e.target.value)} placeholder="Requisitos o notas de la misión"/><label>Categoría</label><select aria-label="Categoría de la misión" value={missionCategory} onChange={e=>setMissionCategory(e.target.value)}><option value="">Elegí una categoría</option>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><div className="form-panel"><div className="panel-head"><b>Objetivos acumulativos</b><button type="button" className="secondary" onClick={()=>setMissionObjectivesDraft(old=>[...old,{id:crypto.randomUUID(),target:"5",unit:"anime",mediaType:"all"}])}>＋ Agregar objetivo</button></div>{missionObjectivesDraft.map((objective,index)=><div className="validation-item" key={objective.id}><label>Meta {index+1}</label><input type="number" min="1" step="1" value={objective.target} onChange={e=>setMissionObjectivesDraft(old=>old.map(item=>item.id===objective.id?{...item,target:e.target.value}:item))}/><label>Contar</label><select value={objective.unit} onChange={e=>setMissionObjectivesDraft(old=>old.map(item=>item.id===objective.id?{...item,unit:e.target.value as "anime"|"episodes"}:item))}><option value="anime">Anime</option><option value="episodes">Episodios vistos</option></select><label>Formato</label><select value={objective.mediaType} onChange={e=>setMissionObjectivesDraft(old=>old.map(item=>item.id===objective.id?{...item,mediaType:e.target.value}:item))}><option value="all">Cualquier formato</option><option value="TV">TV</option><option value="Movie">Película</option><option value="OVA">OVA</option><option value="ONA">ONA</option><option value="Special">Especial</option><option value="Music">Music</option></select><button type="button" className="comment-button" onClick={()=>setMissionObjectivesDraft(old=>old.filter(item=>item.id!==objective.id))}>Quitar objetivo</button></div>)}<small>Podés combinar metas. Los formatos específicos requieren que MAL proporcione el tipo de cada anime; si falta ese dato, el objetivo queda pendiente y no se cuenta.</small></div><label>Asignar anime (opcional)</label><input value={animeSearch} onChange={e=>setAnimeSearch(e.target.value)} placeholder="Buscar en toda tu lista MAL por título o ID"/><div className="anime-picker">{loading?<p>Cargando tu lista MAL...</p>:filteredAnime.map(e=>e.node&&<button key={e.node.id} className={selectedAnime.includes(e.node.id)?"anime-option chosen":"anime-option"} onClick={()=>setSelectedAnime(old=>old.includes(e.node!.id)?old.filter(id=>id!==e.node!.id):[...old,e.node!.id])}><span>{e.node.title}</span><small>#{e.node.id} · {e.list_status?.status??"sin estado"}</small>{selectedAnime.includes(e.node.id)?" ✓":"＋"}</button>)}</div><div className="form-actions"><button className="secondary" onClick={()=>setShowMissionForm(false)}>Cancelar</button><button className="primary" onClick={addMission} disabled={!missionTitle.trim()||!missionCategory||missionObjectivesDraft.some(item=>!Number.isInteger(Number(item.target))||Number(item.target)<1)}>Guardar misión</button></div></div>}
        
        {categories.map(category=><div className="category-block" key={category.id}><div className="category-heading"><div><span className="category-dot"/><h3>{category.name}</h3><small>{missions.filter(m=>m.categoryId===category.id).length} misiones</small></div>{category.kind==="official"?<span className="tag">OFICIAL · PROTEGIDA</span>:<div className="category-actions"><button onClick={()=>renameCategory(category.id)}>Renombrar</button><button onClick={async()=>{if(window.confirm("Eliminar esta categoría y sus misiones?")&&await beforeDeletion("Antes de eliminar la categoría "+category.name)){addActivity("category","Categoría eliminada",category.name,{categoryId:category.id});setAllCategories(old=>old.filter(c=>c.id!==category.id));setAllMissions(old=>old.filter(m=>m.categoryId!==category.id));}}}>Eliminar categoría</button></div>}</div>
          {missions.filter(m=>m.categoryId===category.id&&filteredMissionIds.has(m.id)).map(mission=><article className={missionViewMode==="list"?"mission-card list-view":"mission-card"} key={mission.id}>{editingMissionId===mission.id?<div className="mission-edit-form"><label>Título</label><input value={editMissionTitle} onChange={e=>setEditMissionTitle(e.target.value)}/><label>Descripción</label><textarea aria-label="Descripción de la misión editada" value={editMissionDescription} onChange={e=>setEditMissionDescription(e.target.value)}/><label>Categoría</label><select aria-label="Categoría de la misión editada" value={editMissionCategory} onChange={e=>setEditMissionCategory(e.target.value)}>{categories.map(c=><option key={c.id} value={c.id}>{c.name}</option>)}</select><div className="form-actions"><button className="secondary" onClick={()=>setEditingMissionId(null)}>Cancelar</button><button className="primary" onClick={saveMissionEdit} disabled={!editMissionTitle.trim()||!editMissionCategory}>Guardar cambios</button></div></div>:<div className="mission-top"><div><h4>{mission.title}</h4><p>{mission.description||"Sin descripción"}</p></div><span className="tag">{isMissionComplete(mission)?"COMPLETA":mission.assignedAnimeIds.length?"EN PROGRESO":"SIN ASIGNAR"}</span></div>}{mission.objectives?.map(objective=>{const progress=calculateObjectiveProgress(objective,mission,[...entries,...externalEntries],dateOverrides);return <div className="validation-item" key={objective.id}><b>{objective.name}</b><span>{progress.currentCount} / {progress.targetCount} · {progress.percent}%</span><small>{progress.remaining? "Faltan "+progress.remaining : "Objetivo cumplido"}{progress.unknownAnimeIds.length?" · Datos pendientes de "+progress.unknownAnimeIds.length+" anime":""}</small></div>})}<div className="assigned-list">{mission.assignedAnimeIds.map(id=>{const anime=animeById(id);return <div className="assigned-anime" key={id}>{anime?.main_picture?.medium&&<img src={anime.main_picture.medium} alt=""/>}<span>{anime?.title??"Anime MAL #"+id}</span><button onClick={()=>openDateEditor(mission.id,id)}>Fechas</button><button onClick={()=>removeAnime(mission.id,id)} aria-label="Quitar anime">×</button></div>})}</div>{dateEditor?.missionId===mission.id&&<div className="date-editor"><b>Fechas · {animeById(dateEditor.animeId)?.title??"MAL #"+dateEditor.animeId}</b><label>Inicio</label><input type="date" value={dateDraft.start} onChange={e=>setDateDraft(old=>({...old,start:e.target.value}))}/><label>Finalización</label><input type="date" value={dateDraft.finish} onChange={e=>setDateDraft(old=>({...old,finish:e.target.value}))}/><small>Original de MAL: inicio {dateOverrides[String(dateEditor.animeId)]?.startDateOriginal||"sin fecha"} · finalización {dateOverrides[String(dateEditor.animeId)]?.finishDateOriginal||"sin fecha"}. Las fechas editadas se guardan por separado y no modifican tu cuenta.</small><div className="form-actions"><button className="secondary" onClick={()=>setDateEditor(null)}>Cancelar</button><button className="primary" onClick={saveAnimeDates}>Guardar fechas</button></div></div>}<div className="validation-list"><div className="validation-heading"><b>Validaciones</b><div><button onClick={()=>{setEditingRuleId(null);setTemplateChoiceId("");setRuleTemplateLinkId(null);setTemplateLinkTouched(false);setRuleEditor({missionId:mission.id,mode:"automatic"});setRuleNameDraft("");setRuleLogicDraft({id:crypto.randomUUID(),combinator:"AND",conditions:[{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]});}}>＋ Regla automática</button><button onClick={()=>{setEditingRuleId(null);setTemplateChoiceId("");setRuleTemplateLinkId(null);setRuleEditor({missionId:mission.id,mode:"manual"});setRuleNameDraft("");}}>＋ Requisito manual</button><button onClick={()=>{setEditingRuleId(null);setTemplateChoiceId("");setRuleTemplateLinkId(null);setRuleEditor({missionId:mission.id,mode:"mixed"});setRuleNameDraft("");setRuleLogicDraft({id:crypto.randomUUID(),combinator:"AND",conditions:[{id:crypto.randomUUID(),field:"title",operator:"contains",value:""}]});}}>＋ Requisito mixto</button></div></div>
          {ruleEditor?.missionId===mission.id&&<div className="rule-editor"><b>{editingRuleId?"Editar requisito":ruleEditor.mode==="automatic"?"Nueva regla automática":ruleEditor.mode==="mixed"?"Nuevo requisito mixto":"Nuevo requisito manual"}</b>{ruleTemplates.length>0&&<><label>Usar una plantilla guardada</label><select aria-label="Plantilla de requisito" value={templateChoiceId} onChange={e=>{setTemplateChoiceId(e.target.value);if(e.target.value)applyRuleTemplate(e.target.value,false);else {setRuleTemplateLinkId(null);setTemplateLinkTouched(true);}}}><option value="">Elegir plantilla...</option>{ruleTemplates.map(t=><option key={t.id} value={t.id}>{t.name} · {t.rule.mode==="mixed"?"mixta":t.rule.mode==="manual"?"manual":"automática"}</option>)}</select><button className="comment-button" disabled={!templateChoiceId} onClick={()=>applyRuleTemplate(templateChoiceId,true)}>Vincular plantilla seleccionada</button>{ruleTemplateLinkId&&<><small>Los cambios de esta plantilla se pueden propagar a todas las misiones vinculadas.</small><button className="comment-button" onClick={()=>{setRuleTemplateLinkId(null);setTemplateChoiceId("");setTemplateLinkTouched(true);}}>Desvincular plantilla</button></>}</>}{ruleEditor.mode==="manual"?<><label>Qué requisito querés confirmar?</label><input value={ruleNameDraft} onChange={e=>setRuleNameDraft(e.target.value)} placeholder="Ej. El anime tiene más de 12 episodios"/></>:<>{ruleEditor.mode==="mixed"&&<><label>Nombre del requisito mixto</label><input value={ruleNameDraft} onChange={e=>setRuleNameDraft(e.target.value)} placeholder="Qué vas a comprobar manualmente"/></>}<label>Estructura de condiciones</label><RuleTreeEditor group={ruleLogicDraft} onChange={setRuleLogicDraft}/><small>Podés combinar condiciones y subgrupos. Cada grupo decide si exige todas (AND) o acepta cualquiera (OR). La evaluación se realiza por anime asignado.</small></>}<div className="form-actions"><button className="secondary" onClick={()=>{setRuleEditor(null);setEditingRuleId(null);setTemplateChoiceId("");setRuleTemplateLinkId(null);setTemplateLinkTouched(false);}}>Cancelar</button><button className="primary" onClick={saveRuleDraft} disabled={ruleEditor.mode==="manual"?!ruleNameDraft.trim():ruleEditor.mode==="mixed"?(!hasRuleCondition(ruleLogicDraft)||!ruleNameDraft.trim()):!hasRuleCondition(ruleLogicDraft)}>Guardar requisito</button></div></div>}{mission.requirements.map(rule=>{const result=mission.validationResults?.find(v=>v.ruleId===rule.id);return <div className="validation-item" key={rule.id}>{rule.mode==="manual"||rule.mode==="mixed"?<label className="validation-check"><input type="checkbox" checked={result?.manualConfirmed??false} onChange={e=>confirmRule(mission.id,rule.id,e.target.checked)}/><span>{rule.name}</span></label>:<div className="validation-rule-name">{rule.name}</div>}<span className={"validation-status "+(result?.status==="passed"?"passed":result?.status==="failed"?"failed":"pending")}>{result?.status==="passed"?"CUMPLIDA":result?.status==="failed"?"NO CUMPLE":"PENDIENTE"}</span><button className="comment-button" onClick={()=>saveRuleAsTemplate(rule)}>{rule.templateId?"Actualizar plantilla vinculada":"Guardar plantilla"}</button><button className="comment-button" onClick={()=>startEditRule(mission.id,rule)}>Editar</button><button className="comment-button" onClick={()=>openCommentEditor(mission.id,rule.id)}>{result?.comment?"Editar comentario":"＋ Comentario"}</button><button className="comment-button" onClick={()=>removeRule(mission.id,rule.id)}>Eliminar</button>{commentEditor?.missionId===mission.id&&commentEditor.ruleId===rule.id&&<div className="comment-editor"><textarea value={commentDraft} onChange={e=>setCommentDraft(e.target.value)} placeholder="Comentario opcional"/><div><button className="secondary" onClick={()=>setCommentEditor(null)}>Cancelar</button><button className="primary" onClick={saveRuleComment}>Guardar comentario</button></div></div>}{result?.message&&<p className="validation-comment">{result.message}</p>}{result?.comment&&<p className="validation-comment">{result.comment}</p>}</div>})}{!mission.requirements.length&&<p className="validation-empty">Todavía no hay requisitos de validación.</p>}</div>{(mission.assignmentHistory?.length??0)>0&&<div className="assignment-history"><small>Historial de asignaciones: {mission.assignmentHistory!.length} movimientos · último cambio {new Date(mission.assignmentHistory![mission.assignmentHistory!.length-1].at).toLocaleString("es-AR")}</small></div>}<div className="mission-actions">{mission.isOfficial&&mission.officialSnapshot&&<button onClick={()=>restoreOfficialMission(mission.id)}>Restaurar versión oficial</button>}<button onClick={()=>startEditMission(mission)}>Editar misión</button><button onClick={()=>{setMalIdEditor(malIdEditor===mission.id?null:mission.id);setMalIdDraft("");}}>＋ Asignar por MAL ID</button>{malIdEditor===mission.id&&<div className="mal-id-editor"><label>Buscá un anime por su ID de MyAnimeList</label><div><input inputMode="numeric" value={malIdDraft} onChange={e=>setMalIdDraft(e.target.value)} placeholder="Ej. 5114" onKeyDown={e=>e.key==="Enter"&&!malIdLoading&&void lookupAndAssignAnime(mission.id)}/><button className="primary" disabled={malIdLoading||!malIdDraft.trim()} onClick={()=>void lookupAndAssignAnime(mission.id)}>{malIdLoading?"Buscando...":"Buscar y asignar"}</button><button className="secondary" onClick={()=>setMalIdEditor(null)}>Cancelar</button></div><small>Se consulta MAL directamente. No se modifica tu lista personal.</small></div>}{mission.isOfficial?<span className="tag">MISIÓN OFICIAL</span>:<button onClick={async()=>{if(window.confirm("Eliminar esta misión?")&&await beforeDeletion("Antes de eliminar la misión "+mission.title)){addActivity("mission","Misión eliminada",mission.title,{missionId:mission.id});setAllMissions(old=>old.filter(m=>m.id!==mission.id));}}}>Eliminar misión</button>}</div></article>)}
        </div>)}
        <div className="storage-note">Tus cambios se guardan localmente en este navegador. El historial de actividad también se incluye en los respaldos. La sincronización cifrada usa el Worker aislado de staging. La publicación y cualquier conexión de producción siguen pendientes de autorización.</div></>}
        </>}
      </section>:<section className="panel module"><span className="module-icon"><Trophy aria-hidden="true" focusable="false" /></span><small>MÓDULO YOJOHAN.</small><h2>{active}</h2><p>Esta sección ya tiene su lugar en la aplicación. La vamos a implementar por etapas, conservando tus decisiones y sin automatizar la asignación de anime.</p><span className="tag">EN CONSTRUCCIÓN</span></section>}
      <div className="quick-access" onTouchStart={e=>setTouchStartX(e.touches[0].clientX)} onTouchEnd={e=>{if(touchStartX!==null&&Math.abs(e.changedTouches[0].clientX-touchStartX)>70)setQuickMenuOpen(v=>!v);setTouchStartX(null);}}>
        {quickMenuOpen&&<div className="quick-menu"><div className="quick-menu-head"><b>Acceso rápido · {active}</b><select aria-label="Perfil activo del acceso rápido" value={activeProfileId} onChange={e=>setActiveProfileId(e.target.value)}>{profiles.map(profile=><option key={profile.id} value={profile.id}>{profile.name}</option>)}</select></div>{visibleCommands.map(command=><button key={command.id} onClick={()=>executeCommand(command)}>{command.favorite?"★ ":""}{command.name}</button>)}</div>}
        <div className="quick-favorites">{favoriteCommands.slice(0,4).map(command=><button key={command.id} onClick={()=>executeCommand(command)}>{command.name}</button>)}</div>
        <button className="quick-trigger" onClick={()=>setQuickMenuOpen(v=>!v)} aria-label="Abrir acceso rápido">⚡</button>
      </div>
      <footer className="page-footer"><span>yojohan. · 四畳半</span><span>{lastSync?"MAL · "+lastSync:"ESPERANDO DATOS"}</span></footer>
    </main>
  </div>;
}
