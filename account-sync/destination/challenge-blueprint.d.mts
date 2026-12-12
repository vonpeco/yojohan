export type BlueprintCriterion={title:string;sourceText:string;validationMode:"manual"|"automatic"|"mixed";automaticRule:unknown;manualInstructions:string};
export type ChallengeBlueprint={version:1;name:string;kind:"annual"|"permanent";year?:number;description:string;rules:string;warnings:string[];groups:{name:string;target:number;criteria:BlueprintCriterion[]}[]};
export function validateBlueprint(value:unknown):ChallengeBlueprint;
export function parseBlueprint(text:string):ChallengeBlueprint;
export const blueprintPrompt:string;
