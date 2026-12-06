function validFavorites(value) {
 return value===undefined || (!!value && typeof value==="object" && !Array.isArray(value) && Object.entries(value).every(([year,item])=>/^\d{4}$/.test(year)&&item&&Array.isArray(item.candidateIds)&&item.candidateIds.every(id=>Number.isSafeInteger(id)&&id>0)&&new Set(item.candidateIds).size===item.candidateIds.length&&(item.winnerId===null||item.candidateIds.includes(item.winnerId))));
}
import { validCandidateAnimeIds } from "./criteriaPacks.js";
import { isFeedPost } from "./animeFeed.js";

export function isValidDateOnly(value) {
  if (value === undefined || value === null) return true;
  if (typeof value !== "string" || !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value)) return false;
  const parsed = new Date(value + "T00:00:00.000Z");
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function validateWorkspaceRelations(data, checks) {
  const unique = (items, key = "id") => new Set(items.map(item => item[key])).size === items.length;
  const challenges = data.challenges ?? [];
  const categories = data.categories ?? [];
  const missions = data.missions ?? [];
  const templates = data.ruleTemplates ?? [];
  const criteriaPacks = data.criteriaPacks ?? [];
  const profiles = data.profiles ?? [];
  const commands = data.commands ?? [];
  const validReusePolicy = policy => !!policy && typeof policy === "object" &&
    ["unrestricted", "unique_per_challenge", "same_category_only", "custom"].includes(policy.mode) &&
    (policy.allowedCategoryPairs === undefined ||
      Array.isArray(policy.allowedCategoryPairs) && policy.allowedCategoryPairs.every(pair =>
        Array.isArray(pair) && pair.length === 2 && pair.every(id => typeof id === "string" && id.trim().length > 0)));

  const invalidCriteriaPacks = data.criteriaPacks !== undefined && (
    !Array.isArray(data.criteriaPacks) || new Set(criteriaPacks.map(item => item?.id)).size !== criteriaPacks.length ||
    criteriaPacks.some(pack => !pack || typeof pack.id !== "string" || !pack.id || typeof pack.challengeId !== "string" ||
      (!Array.isArray(challenges) || !challenges.some(challenge => challenge.id === pack.challengeId)) || typeof pack.title !== "string" || !pack.title.trim() ||
      typeof pack.originalText !== "string" || typeof pack.createdAt !== "string" || typeof pack.updatedAt !== "string" ||
      !Array.isArray(pack.criteria) || new Set(pack.criteria.map(item => item?.id)).size !== pack.criteria.length ||
      pack.criteria.some(item => !item || typeof item.id !== "string" || !item.id || typeof item.title !== "string" ||
        typeof item.sourceText !== "string" || !["automatic", "manual", "mixed"].includes(item.validationMode) ||
        !Array.isArray(item.difficulty) || item.difficulty.some(value => !["easy", "medium", "hard"].includes(value)) ||
        !Array.isArray(item.assignedAnimeIds) || item.assignedAnimeIds.some(id => !Number.isInteger(id) || id <= 0) ||
        !validCandidateAnimeIds(item.candidateAnimeIds, item.assignedAnimeIds) ||
        !Array.isArray(item.evidenceIds) || item.evidenceIds.some(id => typeof id !== "string") ||
        !["not_started", "in_progress", "completed", "pending_validation"].includes(item.status)))
  );

  const invalidChallenges = data.challenges !== undefined && (
    !Array.isArray(data.challenges) || !unique(challenges) || challenges.some(item => {
      if (!item || typeof item.id !== "string" || !item.id || typeof item.name !== "string" || !item.name.trim() || !["annual", "permanent"].includes(item.kind) || !["active", "completed", "abandoned", "archived"].includes(item.status)) return true;
      return item.reusePolicy !== undefined && !validReusePolicy(item.reusePolicy);
    })
  );
  if (invalidCriteriaPacks || invalidChallenges ||
      (data.activeChallengeId !== undefined && !challenges.some(item => item.id === data.activeChallengeId)) ||
      !unique(categories) || !unique(missions) ||
      categories.some(category => category.challengeId !== undefined && !challenges.some(challenge => challenge.id === category.challengeId)) ||
      missions.some(mission => !categories.some(category => category.id === mission.categoryId &&
          (mission.challengeId === undefined || category.challengeId === undefined || category.challengeId === mission.challengeId)) ||
        (mission.challengeId !== undefined && !challenges.some(challenge => challenge.id === mission.challengeId)) ||
        !unique(mission.requirements) ||
        (Array.isArray(mission.assignedAnimeIds) &&
          (mission.assignedAnimeIds.some(id => !Number.isInteger(id) || id <= 0) ||
           new Set(mission.assignedAnimeIds).size !== mission.assignedAnimeIds.length)) ||
        (Array.isArray(mission.validationResults) &&
          (!unique(mission.validationResults, "ruleId") ||
           mission.validationResults.some(result => !mission.requirements.some(rule => rule.id === result.ruleId)))) ||
        (Array.isArray(mission.assignmentHistory) &&
          mission.assignmentHistory.some(item => !Number.isInteger(item.animeId) || item.animeId <= 0 ||
            !["assigned", "removed"].includes(item.action) || typeof item.at !== "string" ||
            Number.isNaN(Date.parse(item.at)) ||
            (item.relatedMissionIds !== undefined && (!Array.isArray(item.relatedMissionIds) ||
              item.relatedMissionIds.some(id => typeof id !== "string"))))))) {
    return "Los datos contienen IDs duplicados, asignaciones inválidas o referencias de misión inconsistentes.";
  }

  for (const key of ["externalEntries", "cachedEntries"]) {
    const entries = data[key] ?? [];
    const ids = entries.map(entry => entry.node.id);
    if (new Set(ids).size !== ids.length) return "La colección " + key + " contiene anime duplicados.";
  }
  if (!unique(templates) || missions.some(mission =>
      mission.requirements.some(rule => rule.templateId && !templates.some(template => template.id === rule.templateId)))) {
    return "Las reglas guardadas apuntan a plantillas inexistentes o duplicadas.";
  }
  if (!unique(profiles) || !unique(commands) ||
      (data.activeProfileId !== undefined && !profiles.some(profile => profile.id === data.activeProfileId)) ||
      commands.some(command =>
        (command.scope === "profile" && !profiles.some(profile => profile.id === command.profileId)) ||
        (command.action === "navigate" && !checks.sections.some(section => section.name === command.target)))) {
    return "Los perfiles o comandos guardados contienen referencias inválidas.";
  }
  if (data.dateOverrides !== undefined &&
      Object.entries(data.dateOverrides).some(([id, value]) =>
        !/^[0-9]+$/.test(id) || Number(id) <= 0 ||
        !["startDateOriginal", "finishDateOriginal", "startDateEdited", "finishDateEdited"].every(key =>
          value[key] === undefined || isValidDateOnly(value[key])))) {
    return "Las fechas editadas contienen IDs o fechas inválidas.";
  }
  return "";
}

export function validateBackup(data, checks) {
  const fail = message => ({ ok: false, error: message });
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      data.format !== "awc2027-backup" || data.version !== 1 ||
      !Array.isArray(data.categories) || !Array.isArray(data.missions) ||
      !Array.isArray(data.externalEntries)) {
    return fail("El archivo no tiene el formato de respaldo AWC 2027.");
  }
  const { isCategory, isMission, isEntry, isRuleTemplate, isActivityEntry,
    isDateOverride, isCommandProfile, isQuickCommand, sections } = checks;
  if (!data.categories.every(isCategory) || !data.missions.every(isMission) ||
      !data.externalEntries.every(isEntry)) {
    return fail("El respaldo contiene categorías, misiones o anime con datos incompletos.");
  }
  const optionalArrays = [
    ["cachedEntries", isEntry, "La copia de la lista MAL está incompleta o dañada."],
    ["ruleTemplates", isRuleTemplate, "El respaldo contiene plantillas de reglas inválidas."],
    ["activityLog", isActivityEntry, "El historial de actividad del respaldo está incompleto o dañado."],
    ["profiles", isCommandProfile, "Los perfiles de comandos del respaldo son inválidos."],
    ["commands", isQuickCommand, "Los comandos del respaldo son inválidos."]
  ];
  for (const [key, validator, message] of optionalArrays) {
    if (data[key] !== undefined && (!Array.isArray(data[key]) || !data[key].every(validator))) return fail(message);
  }
  if (data.dateOverrides !== undefined &&
      (!data.dateOverrides || typeof data.dateOverrides !== "object" || Array.isArray(data.dateOverrides) ||
       Object.entries(data.dateOverrides).some(([id, value]) => !/^\d+$/.test(id) || !isDateOverride(value)))) {
    return fail("Las fechas editadas del respaldo están incompletas o dañadas.");
  }

  if (data.feedPosts !== undefined && (!Array.isArray(data.feedPosts) || !data.feedPosts.every(isFeedPost) || new Set(data.feedPosts.map(p=>p.id)).size !== data.feedPosts.length)) return fail("Publicaciones inválidas.");
  if (!validFavorites(data.favorites)) return fail("Favoritos por año inválidos.");
  const relationError = validateWorkspaceRelations(data, { sections });
  if (relationError) return fail(relationError);
  return { ok: true, error: "" };
}

export function validateStoredWorkspace(data, checks) {
  const fail = message => ({ ok: false, error: message });
  if (!data || typeof data !== "object" || Array.isArray(data)) return fail("El espacio guardado no tiene una estructura válida.");
  const { isCategory, isMission, isEntry, isRuleTemplate, isActivityEntry,
    isDateOverride, isCommandProfile, isQuickCommand, sections } = checks;
  const arrays = [
    ["categories", isCategory], ["missions", isMission],
    ["externalEntries", isEntry], ["cachedEntries", isEntry],
    ["ruleTemplates", isRuleTemplate], ["activityLog", isActivityEntry],
    ["profiles", isCommandProfile], ["commands", isQuickCommand]
  ];
  for (const [key, validator] of arrays) {
    if (data[key] !== undefined && (!Array.isArray(data[key]) || !data[key].every(validator))) {
      return fail("Los datos guardados en " + key + " están incompletos o dañados.");
    }
  }
  if (data.dateOverrides !== undefined &&
      (!data.dateOverrides || typeof data.dateOverrides !== "object" || Array.isArray(data.dateOverrides) ||
       Object.entries(data.dateOverrides).some(([id, value]) => !/^\d+$/.test(id) || !isDateOverride(value)))) {
    return fail("Las fechas editadas guardadas están incompletas o dañadas.");
  }
  if ((data.syncCode !== undefined && typeof data.syncCode !== "string") ||
      (data.cloudVersion !== undefined && (!Number.isInteger(data.cloudVersion) || data.cloudVersion < 0)) ||
      (data.lastSyncedSnapshot !== undefined && typeof data.lastSyncedSnapshot !== "string") ||
      (data.activeProfileId !== undefined && typeof data.activeProfileId !== "string")) {
    return fail("La configuración de sincronización o perfiles está dañada.");
  }
  if (data.feedPosts !== undefined && (!Array.isArray(data.feedPosts) || !data.feedPosts.every(isFeedPost) || new Set(data.feedPosts.map(p=>p.id)).size !== data.feedPosts.length)) return fail("Publicaciones inválidas.");
  if (!validFavorites(data.favorites)) return fail("Favoritos por año inválidos.");
  const relationError = validateWorkspaceRelations(data, { sections });
  if (relationError) return fail(relationError);
  return { ok: true, error: "" };
}


const cloneJson = value => JSON.parse(JSON.stringify(value));

/** Builds a portable backup from the complete local AWC workspace. */
export function createBackupPayload(workspace, metadata = {}) {
  return {
    format: "awc2027-backup", version: 1,
    feedPosts: cloneJson(workspace.feedPosts ?? []),
    favorites: cloneJson(workspace.favorites ?? {}),
    exportedAt: metadata.exportedAt ?? new Date().toISOString(),
    username: metadata.username ?? "VonPeco",
    categories: cloneJson(workspace.categories ?? []),
    missions: cloneJson(workspace.missions ?? []),
    externalEntries: cloneJson(workspace.externalEntries ?? []),
    cachedEntries: cloneJson(workspace.cachedEntries ?? []),
    ruleTemplates: cloneJson(workspace.ruleTemplates ?? []),
    activityLog: cloneJson(workspace.activityLog ?? []),
    dateOverrides: cloneJson(workspace.dateOverrides ?? {}),
    profiles: cloneJson(workspace.profiles ?? []),
    activeProfileId: workspace.activeProfileId,
    commands: cloneJson(workspace.commands ?? []),
    criteriaPacks: cloneJson(workspace.criteriaPacks ?? []),
    challenges: cloneJson(workspace.challenges ?? []),
    activeChallengeId: workspace.activeChallengeId
  };
}

/** Produces the exact workspace fields restored by the import flow. */
export function restoreBackupPayload(data) {
  return {
    feedPosts: cloneJson(data.feedPosts ?? []),
    favorites: cloneJson(data.favorites ?? {}),
    categories: data.categories.map((category, index) => ({ ...cloneJson(category), kind: category.kind === "official" ? "official" : "custom", order: typeof category.order === "number" ? category.order : index })),
    missions: cloneJson(data.missions),
    externalEntries: cloneJson(data.externalEntries),
    cachedEntries: cloneJson(Array.isArray(data.cachedEntries) ? data.cachedEntries : []),
    ruleTemplates: cloneJson(Array.isArray(data.ruleTemplates) ? data.ruleTemplates : []),
    activityLog: cloneJson(Array.isArray(data.activityLog) ? data.activityLog : []),
    dateOverrides: cloneJson(data.dateOverrides && typeof data.dateOverrides === "object" ? data.dateOverrides : {}),
    profiles: Array.isArray(data.profiles) && data.profiles.length ? cloneJson(data.profiles) : undefined,
    activeProfileId: typeof data.activeProfileId === "string" ? data.activeProfileId : undefined,
    commands: Array.isArray(data.commands) ? cloneJson(data.commands).map(command => command.id === "cmd-sync" && command.name === "Sincronizar MAL" ? { ...command, name: "Actualizar MAL (solo lectura)" } : command) : undefined,
    criteriaPacks: cloneJson(data.criteriaPacks ?? []),
    challenges: cloneJson(data.challenges ?? []),
    activeChallengeId: data.activeChallengeId
  };
}

const portableCollections = [
  ["challenges","Challenges"],["criteriaPacks","Paquetes de consignas"],["categories","Categorías"],
  ["missions","Misiones"],["feedPosts","Publicaciones y borradores"],["externalEntries","Anime externos"],
  ["cachedEntries","Caché de MyAnimeList"],["ruleTemplates","Plantillas"],["activityLog","Actividad"],
  ["profiles","Perfiles"],["commands","Comandos"],["dateOverrides","Fechas editadas"],["favorites","Favoritos por año"]
];

function portableRecords(backup,key) {
  if(key==="dateOverrides"||key==="favorites") return new Map(Object.entries(backup[key]??{}));
  return new Map((backup[key]??[]).map(record=>[record.id??record.node.id,record]));
}

export function previewBackup(current,incoming) {
  const summarize=(label,before,after)=>({
    label,
    added:[...after.keys()].filter(id=>!before.has(id)).length,
    changed:[...after].filter(([id,item])=>before.has(id)&&JSON.stringify(before.get(id))!==JSON.stringify(item)).length,
    removed:[...before.keys()].filter(id=>!after.has(id)).length
  });
  const criteria=backup=>new Map((backup.criteriaPacks??[]).flatMap(pack=>
    pack.criteria.map(item=>[JSON.stringify([pack.id,item.id]),item])));
  return [
    ...portableCollections.map(([key,label])=>summarize(label,portableRecords(current,key),portableRecords(incoming,key))),
    summarize("Consignas",criteria(current),criteria(incoming))
  ].filter(row=>row.added||row.changed||row.removed);
}

export function addFromBackup(current,incoming) {
  const combined={...current};
  for(const [key] of portableCollections) {
    const before=portableRecords(current,key),after=portableRecords(incoming,key);
    if(key==="criteriaPacks"){
      for(const [id,pack] of before) {
        const incomingPack=after.get(id);
        if(!incomingPack||incomingPack.challengeId!==pack.challengeId)continue;
        const existingIds=new Set(pack.criteria.map(item=>item.id));
        before.set(id,{...pack,criteria:[...pack.criteria,...incomingPack.criteria.filter(item=>!existingIds.has(item.id))]});
      }
    }
    if(key==="favorites") for(const [year,item] of after){const existing=before.get(year);if(existing)before.set(year,{candidateIds:[...new Set([...existing.candidateIds,...item.candidateIds])],winnerId:existing.winnerId??item.winnerId});}
    for(const [id,item] of after) if(!before.has(id))before.set(id,item);
    combined[key]=(key==="dateOverrides"||key==="favorites")?Object.fromEntries(before):[...before.values()];
  }
  return combined;
}

export function selectBackupContent(backup, type, id) {
  const subset={format:backup.format,version:backup.version,categories:[],missions:[],externalEntries:[]};
  if(type==="post") {
    return {...subset,feedPosts:(backup.feedPosts??[]).filter(post=>post.id===id)};
  }
  const challenges=(backup.challenges??[]).filter(challenge=>challenge.id===id);
  const criteriaPacks=(backup.criteriaPacks??[]).filter(pack=>pack.challengeId===id);
  const categories=(backup.categories??[]).filter(category=>category.challengeId===id);
  const categoryIds=new Set(categories.map(category=>category.id));
  const missions=(backup.missions??[]).filter(mission=>categoryIds.has(mission.categoryId));
  const animeIds=new Set([
    ...missions.flatMap(mission=>mission.assignedAnimeIds??[]),
    ...criteriaPacks.flatMap(pack=>pack.criteria.flatMap(item=>[...item.assignedAnimeIds,...(item.candidateAnimeIds??[])]))
  ]);
  return {...subset,challenges,criteriaPacks,categories,missions,
    ruleTemplates:backup.ruleTemplates??[],
    externalEntries:(backup.externalEntries??[]).filter(entry=>animeIds.has(entry.node.id)),
    cachedEntries:(backup.cachedEntries??[]).filter(entry=>animeIds.has(entry.node.id))
  };
}
