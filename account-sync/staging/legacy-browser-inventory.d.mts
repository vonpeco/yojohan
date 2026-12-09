export type InventoryRow={source:string;state:"stable";recordCount:number;byteLength:number}|{source:string;state:"unavailable"|"changed"};
export type InventoryReport={sources:InventoryRow[];stableSources:number;unavailableSources:string[];changedSources:string[];plannerCloudState:"not-created"|"record-found"|"unconfirmed";atomicSnapshotVerified:false;readyForCutover:false};
export function inspectOwnerBrowser(options:{location:Pick<Location,"origin"|"pathname">;storage:Pick<Storage,"getItem">;indexedDB:IDBFactory;slug:string;includePrivate?:boolean;request?:typeof fetch}):Promise<InventoryReport>;
export function readExistingCheckpoints(indexedDB:IDBFactory):Promise<unknown[]>;
export type ScopedArchive={format:"yojohan-scoped-backup";version:1;id:string;wrappedKey:unknown;sealedManifest:unknown;chunks:unknown[]};
export function prepareOwnerScopedBackup(options:Parameters<typeof inspectOwnerBrowser>[0]):Promise<{recoveryCode:string;archive:ScopedArchive}>;
export function openScopedBackup(recoveryCode:string,archive:unknown):Promise<{scopeVerified:true;readyForCutover:false}>;
