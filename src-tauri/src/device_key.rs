//! A vault key bound to this computer and Windows session.
//!
//! The key is 32 random bytes, sealed with DPAPI for the current user and
//! stored in the app's local data folder. A vault sealed with it opens
//! without a passphrase, here only. The file is never replaced: if it can no
//! longer be read, vaults sealed with it stay closed rather than silently
//! getting a new key.

use std::fs;
use std::io::Write;
use std::path::Path;
use tauri::Manager;

const FILE: &str = "vault-device.key";
const UNAVAILABLE: &str = "Clé de cet ordinateur indisponible.";

#[tauri::command]
pub fn device_vault_key(app: tauri::AppHandle) -> Result<Vec<u8>, String> {
    let folder = app
        .path()
        .app_local_data_dir()
        .map_err(|_| UNAVAILABLE.to_string())?;
    key_in(&folder).map_err(|_| UNAVAILABLE.to_string())
}

fn key_in(folder: &Path) -> Result<Vec<u8>, ()> {
    let path = folder.join(FILE);
    match fs::read(&path) {
        Ok(sealed) => return checked(dpapi::unprotect(&sealed)?),
        Err(e) if e.kind() != std::io::ErrorKind::NotFound => return Err(()),
        Err(_) => {}
    }
    fs::create_dir_all(folder).map_err(|_| ())?;
    let key = dpapi::random()?;
    let sealed = dpapi::protect(&key)?;
    // create_new: two windows starting at once keep the first key.
    match fs::OpenOptions::new()
        .write(true)
        .create_new(true)
        .open(&path)
    {
        Ok(mut file) => {
            if file
                .write_all(&sealed)
                .and_then(|_| file.sync_all())
                .is_err()
            {
                drop(file);
                let _ = fs::remove_file(&path);
                return Err(());
            }
            Ok(key)
        }
        Err(e) if e.kind() == std::io::ErrorKind::AlreadyExists => {
            checked(dpapi::unprotect(&fs::read(&path).map_err(|_| ())?)?)
        }
        Err(_) => Err(()),
    }
}

fn checked(key: Vec<u8>) -> Result<Vec<u8>, ()> {
    if key.len() == 32 {
        Ok(key)
    } else {
        Err(())
    }
}

#[cfg(windows)]
mod dpapi {
    use std::ptr::{null, null_mut};
    use windows_sys::Win32::Foundation::LocalFree;
    use windows_sys::Win32::Security::Cryptography::{
        BCryptGenRandom, CryptProtectData, CryptUnprotectData, BCRYPT_USE_SYSTEM_PREFERRED_RNG,
        CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    };

    const ENTROPY: &[u8] = b"plivoile-vault-device-v1";

    fn blob(data: &[u8]) -> CRYPT_INTEGER_BLOB {
        CRYPT_INTEGER_BLOB {
            cbData: data.len() as u32,
            pbData: data.as_ptr() as *mut u8,
        }
    }

    fn take(out: CRYPT_INTEGER_BLOB) -> Vec<u8> {
        // SAFETY: DPAPI returned this buffer of cbData bytes; we copy it and
        // free it with LocalFree as documented.
        unsafe {
            let bytes = std::slice::from_raw_parts(out.pbData, out.cbData as usize).to_vec();
            LocalFree(out.pbData as _);
            bytes
        }
    }

    pub fn random() -> Result<Vec<u8>, ()> {
        let mut key = vec![0u8; 32];
        // SAFETY: the buffer is valid for its length.
        let status = unsafe {
            BCryptGenRandom(
                null_mut(),
                key.as_mut_ptr(),
                key.len() as u32,
                BCRYPT_USE_SYSTEM_PREFERRED_RNG,
            )
        };
        if status == 0 {
            Ok(key)
        } else {
            Err(())
        }
    }

    pub fn protect(data: &[u8]) -> Result<Vec<u8>, ()> {
        let input = blob(data);
        let entropy = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        };
        // SAFETY: every pointer is valid for the duration of the call.
        let ok = unsafe {
            CryptProtectData(
                &input,
                null(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 {
            return Err(());
        }
        Ok(take(out))
    }

    pub fn unprotect(data: &[u8]) -> Result<Vec<u8>, ()> {
        let input = blob(data);
        let entropy = blob(ENTROPY);
        let mut out = CRYPT_INTEGER_BLOB {
            cbData: 0,
            pbData: null_mut(),
        };
        // SAFETY: every pointer is valid for the duration of the call.
        let ok = unsafe {
            CryptUnprotectData(
                &input,
                null_mut(),
                &entropy,
                null(),
                null(),
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        if ok == 0 {
            return Err(());
        }
        Ok(take(out))
    }
}

// Elsewhere the vault keeps its passphrase: no unprotected key on disk.
#[cfg(not(windows))]
mod dpapi {
    pub fn random() -> Result<Vec<u8>, ()> {
        Err(())
    }
    pub fn protect(_: &[u8]) -> Result<Vec<u8>, ()> {
        Err(())
    }
    pub fn unprotect(_: &[u8]) -> Result<Vec<u8>, ()> {
        Err(())
    }
}

#[cfg(all(test, windows))]
mod tests {
    use super::*;

    fn folder(name: &str) -> std::path::PathBuf {
        let dir = std::env::temp_dir().join(format!("plivoile-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        dir
    }

    #[test]
    fn the_key_is_created_once_then_read_back() {
        let dir = folder("device-key");
        let first = key_in(&dir).unwrap();
        assert_eq!(first.len(), 32);
        assert_eq!(key_in(&dir).unwrap(), first);
        // The file holds the sealed key, never the key itself.
        let stored = fs::read(dir.join(FILE)).unwrap();
        assert!(!stored.windows(32).any(|w| w == first.as_slice()));
        fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn a_damaged_key_file_is_refused_and_kept() {
        let dir = folder("device-key-damaged");
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join(FILE), b"not a dpapi blob").unwrap();
        assert!(key_in(&dir).is_err());
        assert_eq!(fs::read(dir.join(FILE)).unwrap(), b"not a dpapi blob");
        fs::remove_dir_all(&dir).unwrap();
    }
}
