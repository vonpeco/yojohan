export type InventoryRow={source:string;state:"stable";recordCount:number;byteLength:number}|{source:string;state:"unavailable"|"changed"};
export type InventoryReport={sources:InventoryRow[];stableSources:number;unavailableSources:string[];changedSources:string[];plannerCloudState:"not-created"|"record-found"|"unconfirmed";atomicSnapshotVerified:false;readyForCutover:false};
export function inspectOwnerBrowser(options:{location:Pick<Location,"origin"|"pathname">;storage:Pick<Storage,"getItem">;indexedDB:IDBFactory;slug:string;includePrivate?:boolean;request?:typeof fetch}):Promise<InventoryReport>;
export function readExistingCheckpoints(indexedDB:IDBFactory):Promise<unknown[]>;
export type ScopedArchive={format:"yojohan-scoped-backup";version:1;id:string;wrappedKey:unknown;sealedManifest:unknown;chunks:unknown[]};
export function prepareOwnerScopedBackup(options:Parameters<typeof inspectOwnerBrowser>[0]):Promise<{recoveryCode:string;archive:ScopedArchive}>;
export function openScopedBackup(recoveryCode:string,archive:unknown):Promise<{scopeVerified:true;readyForCutover:false}>;

export type MigrationPreview={records:number;conflicts:number;groups:{collection:string;records:number;conflicts:number;singleSource:number}[];sources:{source:string;state:string;recordCount:number|null}[];differences:{collection:string;recordId:string;variants:{sha256:string;sources:string[]}[]}[];archiveOnly:string[];excluded:string[];planSha256:string;readyForCutover:false};
export function previewOwnerMigration(recoveryCode:string,archive:unknown):Promise<MigrationPreview>;
