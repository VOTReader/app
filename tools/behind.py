#!/usr/bin/env python3
"""Runs a command behind whatever he is doing on this PC, and keeps it there (Windows).

    python tools/behind.py node tools/e2e-pages.mjs

A lower priority alone does not last in a browser: Chrome gives the page in front, and what draws it, normal priority again.
In a Windows job that has a priority of its own nothing can raise itself."""
import ctypes
import subprocess
import sys
from ctypes import wintypes

BELOW_NORMAL, HAS_PRIORITY, BASIC = 0x4000, 0x20, 2   # BELOW_NORMAL_PRIORITY_CLASS, JOB_OBJECT_LIMIT_PRIORITY_CLASS, JobObjectBasicLimitInformation


class Limits(ctypes.Structure):
    """JOBOBJECT_BASIC_LIMIT_INFORMATION"""
    _fields_ = [('process_time', ctypes.c_int64), ('job_time', ctypes.c_int64), ('flags', wintypes.DWORD),
                ('least', ctypes.c_size_t), ('most', ctypes.c_size_t), ('processes', wintypes.DWORD),
                ('affinity', ctypes.c_size_t), ('priority', wintypes.DWORD), ('scheduling', wintypes.DWORD)]


def behind():
    """This process, and all that it starts from now on. Where Windows says no, the command runs as it is."""
    k = ctypes.WinDLL('kernel32')
    k.CreateJobObjectW.restype = k.GetCurrentProcess.restype = wintypes.HANDLE
    k.SetInformationJobObject.argtypes = [wintypes.HANDLE, ctypes.c_int, ctypes.c_void_p, wintypes.DWORD]
    k.AssignProcessToJobObject.argtypes = [wintypes.HANDLE, wintypes.HANDLE]
    job, limits = k.CreateJobObjectW(None, None), Limits(flags=HAS_PRIORITY, priority=BELOW_NORMAL)
    k.SetInformationJobObject(job, BASIC, ctypes.byref(limits), ctypes.sizeof(limits))
    k.AssignProcessToJobObject(job, k.GetCurrentProcess())


if __name__ == '__main__':
    behind()
    sys.exit(subprocess.run(sys.argv[1:]).returncode)
