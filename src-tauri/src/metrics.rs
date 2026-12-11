use std::collections::{HashMap, HashSet};

#[cfg(windows)]
mod win_mem {
    use super::*;
    use std::ffi::c_void;
    use std::mem::{size_of, zeroed};

    const TH32CS_SNAPPROCESS: u32 = 0x0000_0002;
    const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
    const PROCESS_VM_READ: u32 = 0x0010;
    const INVALID_HANDLE_VALUE: isize = -1;

    #[repr(C)]
    struct ProcessEntry32W {
        dw_size: u32,
        cnt_usage: u32,
        th32_process_id: u32,
        th32_default_heap_id: usize,
        th32_module_id: u32,
        cnt_threads: u32,
        th32_parent_process_id: u32,
        pc_pri_class_base: i32,
        dw_flags: u32,
        sz_exe_file: [u16; 260],
    }

    #[repr(C)]
    struct ProcessMemoryCounters {
        cb: u32,
        page_fault_count: u32,
        peak_working_set_size: usize,
        working_set_size: usize,
        quota_peak_paged_pool_usage: usize,
        quota_paged_pool_usage: usize,
        quota_peak_non_paged_pool_usage: usize,
        quota_non_paged_pool_usage: usize,
        pagefile_usage: usize,
        peak_pagefile_usage: usize,
    }

    #[link(name = "kernel32")]
    extern "system" {
        fn GetCurrentProcessId() -> u32;
        fn CreateToolhelp32Snapshot(dw_flags: u32, th32_process_id: u32) -> isize;
        fn Process32FirstW(h_snapshot: isize, lppe: *mut ProcessEntry32W) -> i32;
        fn Process32NextW(h_snapshot: isize, lppe: *mut ProcessEntry32W) -> i32;
        fn OpenProcess(dw_desired_access: u32, b_inherit_handle: i32, dw_process_id: u32)
            -> isize;
        fn CloseHandle(h_object: isize) -> i32;
        fn K32GetProcessMemoryInfo(
            process: isize,
            ppsmem_counters: *mut ProcessMemoryCounters,
            cb: u32,
        ) -> i32;
    }

    fn get_process_working_set_bytes(pid: u32) -> u64 {
        if pid == 0 {
            return 0;
        }
        unsafe {
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_VM_READ, 0, pid);
            let handle = if handle == 0 {
                OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid)
            } else {
                handle
            };
            if handle == 0 {
                return 0;
            }
            let mut counters: ProcessMemoryCounters = zeroed();
            counters.cb = size_of::<ProcessMemoryCounters>() as u32;
            let ok = K32GetProcessMemoryInfo(
                handle,
                &mut counters as *mut ProcessMemoryCounters,
                counters.cb,
            );
            CloseHandle(handle);
            let _ = c_void::from;
            if ok != 0 {
                counters.working_set_size as u64
            } else {
                0
            }
        }
    }

    fn build_children_map() -> HashMap<u32, Vec<u32>> {
        let mut children: HashMap<u32, Vec<u32>> = HashMap::new();
        unsafe {
            let snap = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0);
            if snap == INVALID_HANDLE_VALUE || snap == 0 {
                return children;
            }
            let mut entry: ProcessEntry32W = zeroed();
            entry.dw_size = size_of::<ProcessEntry32W>() as u32;
            if Process32FirstW(snap, &mut entry as *mut ProcessEntry32W) != 0 {
                loop {
                    children
                        .entry(entry.th32_parent_process_id)
                        .or_default()
                        .push(entry.th32_process_id);
                    if Process32NextW(snap, &mut entry as *mut ProcessEntry32W) == 0 {
                        break;
                    }
                }
            }
            CloseHandle(snap);
        }
        children
    }

    fn collect_subtree(root_pid: u32, children_map: &HashMap<u32, Vec<u32>>) -> HashSet<u32> {
        let mut visited = HashSet::new();
        if root_pid == 0 {
            return visited;
        }
        let mut stack = vec![root_pid];
        while let Some(pid) = stack.pop() {
            if visited.insert(pid) {
                if let Some(kids) = children_map.get(&pid) {
                    for &kid in kids {
                        if !visited.contains(&kid) {
                            stack.push(kid);
                        }
                    }
                }
            }
        }
        visited
    }

    pub struct MemorySnapshot {
        pub total_ram_mb: f64,
        pub hub_ram_mb: f64,
        pub games_ram_mb: f64,
        pub ram_by_browser_pid: HashMap<u32, f64>,
    }

    pub fn measure_memory(browser_pids: &[u32]) -> MemorySnapshot {
        let children_map = build_children_map();
        let current_pid = unsafe { GetCurrentProcessId() };

        let mut unique_browser_pids: Vec<u32> = browser_pids
            .iter()
            .copied()
            .filter(|&p| p > 0)
            .collect();
        unique_browser_pids.sort_unstable();
        unique_browser_pids.dedup();

        let mut all_game_pids = HashSet::new();
        let mut ram_by_browser_pid = HashMap::new();

        for &bpid in &unique_browser_pids {
            let tree = collect_subtree(bpid, &children_map);
            let mut sum_bytes: u64 = 0;
            for pid in &tree {
                all_game_pids.insert(*pid);
                sum_bytes += get_process_working_set_bytes(*pid);
            }
            let mb = (sum_bytes as f64) / (1024.0 * 1024.0);
            ram_by_browser_pid.insert(bpid, (mb * 10.0).round() / 10.0);
        }

        let hub_tree = collect_subtree(current_pid, &children_map);
        let mut hub_only_bytes: u64 = 0;
        let mut total_pids = all_game_pids.clone();
        for pid in hub_tree {
            total_pids.insert(pid);
            if !all_game_pids.contains(&pid) {
                hub_only_bytes += get_process_working_set_bytes(pid);
            }
        }

        let mut games_bytes: u64 = 0;
        for pid in &all_game_pids {
            games_bytes += get_process_working_set_bytes(*pid);
        }

        let hub_ram_mb = ((hub_only_bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
        let games_ram_mb = ((games_bytes as f64) / (1024.0 * 1024.0) * 10.0).round() / 10.0;
        let total_ram_mb = ((hub_ram_mb + games_ram_mb) * 10.0).round() / 10.0;

        MemorySnapshot {
            total_ram_mb,
            hub_ram_mb,
            games_ram_mb,
            ram_by_browser_pid,
        }
    }
}

#[cfg(not(windows))]
mod win_mem {
    use super::*;
    pub struct MemorySnapshot {
        pub total_ram_mb: f64,
        pub hub_ram_mb: f64,
        pub games_ram_mb: f64,
        pub ram_by_browser_pid: HashMap<u32, f64>,
    }

    pub fn measure_memory(_browser_pids: &[u32]) -> MemorySnapshot {
        MemorySnapshot {
            total_ram_mb: 0.0,
            hub_ram_mb: 0.0,
            games_ram_mb: 0.0,
            ram_by_browser_pid: HashMap::new(),
        }
    }
}

pub use win_mem::measure_memory;
