import { createContext, useContext } from 'react';
import * as LocalAuthentication from 'expo-local-authentication';
export const APP_LOCK_KEY='app_lock_enabled';
export async function authenticateDevice(message:string){
  if(await LocalAuthentication.getEnrolledLevelAsync()===LocalAuthentication.SecurityLevel.NONE)throw new Error('Set up a device PIN or biometric authentication first.');
  const result=await LocalAuthentication.authenticateAsync({promptMessage:message,disableDeviceFallback:false,biometricsSecurityLevel:'strong'});
  if(!result.success)throw new Error('Device authentication was not completed.');
}
export const SecurityContext=createContext<{enabled:boolean;changeEnabled:(enabled:boolean)=>Promise<void>;reload:()=>void}|null>(null);
export function useSecurity(){
  const security=useContext(SecurityContext);
  if(!security)throw new Error('Security settings unavailable.');
  return security;
}
