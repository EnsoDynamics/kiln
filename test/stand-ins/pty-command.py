# A helper for the stand-in `agy` in Kiln's tests, not part of the main program. It runs one
# command the way Antigravity CLI runs a `run_command`: as a process that leads its own session on
# a terminal, which is how Kiln tells a command from the program's other child processes.
#
#   python3 pty-command.py "npm test"
import fcntl
import os
import pty
import sys
import termios

master, slave = pty.openpty()
os.setsid()
fcntl.ioctl(slave, termios.TIOCSCTTY, 0)
os.tcsetpgrp(slave, os.getpgrp())
# The terminal stays open for as long as the command runs: the command reads it, and holds its other end.
os.set_inheritable(master, True)
os.dup2(slave, 0)
os.execv("/bin/sh", ["sh", "-c", sys.argv[1]])
