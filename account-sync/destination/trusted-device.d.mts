export function isDeviceKey(key:unknown):key is CryptoKey;
export function loadDeviceKey(owner:string):Promise<CryptoKey|null>;
export function rememberDeviceKey(owner:string,key:CryptoKey):Promise<void>;
export function forgetDeviceKey(owner:string):Promise<void>;
