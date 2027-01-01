use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Condvar, Mutex};

/// Prevents the OS from automatically entering sleep mode or turning off the display
/// while a Focus session is actively running.
pub struct SleepBlocker {
    desired: Arc<(Mutex<bool>, Condvar)>,
    is_active: Arc<AtomicBool>,
}

impl SleepBlocker {
    pub fn new() -> Self {
        let desired = Arc::new((Mutex::new(false), Condvar::new()));
        let is_active = Arc::new(AtomicBool::new(false));

        #[cfg(target_os = "windows")]
        Self::spawn_windows_worker(Arc::clone(&desired), Arc::clone(&is_active));

        #[cfg(target_os = "macos")]
        Self::spawn_macos_worker(Arc::clone(&desired), Arc::clone(&is_active));

        Self { desired, is_active }
    }

    pub fn set_active(&self, enabled: bool) -> bool {
        let (lock, cvar) = &*self.desired;
        if let Ok(mut guard) = lock.lock() {
            *guard = enabled;
            cvar.notify_all();
        }
        #[cfg(not(any(target_os = "windows", target_os = "macos")))]
        {
            self.is_active.store(enabled, Ordering::SeqCst);
        }
        enabled
    }

    pub fn is_active(&self) -> bool {
        self.is_active.load(Ordering::Relaxed)
    }

    #[cfg(target_os = "windows")]
    fn spawn_windows_worker(
        desired: Arc<(Mutex<bool>, Condvar)>,
        is_active: Arc<AtomicBool>,
    ) {
        use std::thread;
        use std::time::Duration;

        // Windows SetThreadExecutionState flags (kernel32.dll)
        const ES_CONTINUOUS: u32 = 0x8000_0000;
        const ES_SYSTEM_REQUIRED: u32 = 0x0000_0001;
        const ES_DISPLAY_REQUIRED: u32 = 0x0000_0002;

        extern "system" {
            fn SetThreadExecutionState(es_flags: u32) -> u32;
        }

        // SetThreadExecutionState is per-thread on Windows, so a single dedicated
        // thread must both assert and clear the execution state.
        thread::spawn(move || {
            let (lock, cvar) = &*desired;
            let mut currently_blocking = false;

            loop {
                let want = {
                    let guard = match lock.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    if currently_blocking {
                        // Re-assert periodically every 30s while active
                        let (g, _) = cvar
                            .wait_timeout(guard, Duration::from_secs(30))
                            .unwrap_or_else(|p| p.into_inner());
                        *g
                    } else if *guard {
                        *guard
                    } else {
                        let g = cvar.wait(guard).unwrap_or_else(|p| p.into_inner());
                        *g
                    }
                };

                if want {
                    unsafe {
                        SetThreadExecutionState(
                            ES_CONTINUOUS | ES_SYSTEM_REQUIRED | ES_DISPLAY_REQUIRED,
                        );
                    }
                    currently_blocking = true;
                    is_active.store(true, Ordering::SeqCst);
                } else if currently_blocking {
                    unsafe {
                        SetThreadExecutionState(ES_CONTINUOUS);
                    }
                    currently_blocking = false;
                    is_active.store(false, Ordering::SeqCst);
                }
            }
        });
    }

    #[cfg(target_os = "macos")]
    fn spawn_macos_worker(
        desired: Arc<(Mutex<bool>, Condvar)>,
        is_active: Arc<AtomicBool>,
    ) {
        use std::process::{Child, Command};
        use std::thread;

        thread::spawn(move || {
            let (lock, cvar) = &*desired;
            let mut child: Option<Child> = None;

            loop {
                let want = {
                    let guard = match lock.lock() {
                        Ok(g) => g,
                        Err(poisoned) => poisoned.into_inner(),
                    };
                    if (child.is_some()) == *guard {
                        let g = cvar.wait(guard).unwrap_or_else(|p| p.into_inner());
                        *g
                    } else {
                        *guard
                    }
                };

                if want && child.is_none() {
                    let pid = std::process::id().to_string();
                    if let Ok(proc) = Command::new("caffeinate")
                        .args(["-d", "-i", "-w", &pid])
                        .spawn()
                    {
                        child = Some(proc);
                        is_active.store(true, Ordering::SeqCst);
                    }
                } else if !want {
                    if let Some(mut proc) = child.take() {
                        let _ = proc.kill();
                        let _ = proc.wait();
                    }
                    is_active.store(false, Ordering::SeqCst);
                }
            }
        });
    }
}
