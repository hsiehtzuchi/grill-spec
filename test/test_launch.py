"""All fixtures use a private temp directory. Pass --live for a temporary macOS job."""
from pathlib import Path
import os
import plistlib
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch
from uuid import uuid4

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tools'))
import launch as agent

LIVE = '--live' in sys.argv
if LIVE:
    sys.argv.remove('--live')


class Launcher(unittest.TestCase):
    def setUp(self):
        parent = ROOT / '.local/ondemand'
        parent.mkdir(mode=0o700, exist_ok=True)
        temp = tempfile.TemporaryDirectory(dir=parent, prefix='launch-fake-')
        self.addCleanup(temp.cleanup)
        self.base = Path(temp.name)
        self.label = 'io.github.grill-spec.test-' + uuid4().hex
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', 0))
            self.port = sock.getsockname()[1]
        fields = patch.multiple(agent, LABEL=self.label, AGENTS=self.base, APP=self.base/'private', ROOT=self.base, PORT=self.port)
        fields.start()
        self.addCleanup(fields.stop)
        self.plist = self.base / (self.label + '.plist')
        for name in agent.FILES:
            p = self.base / name
            p.parent.mkdir(parents=True, exist_ok=True)
            p.write_text('// fixture')
        self.script = self.base / 'tools/ondemand.mjs'
        self.script.write_text("""
import {createServer} from 'node:net';
const server=createServer(conn=>{
  conn.end(String(process.pid));
  server.close();
});
server.listen({fd:3});
setTimeout(()=>process.exit(1),5000).unref();
""")

    def test_pinned_job(self):
        checksum = agent.digest(self.base, agent.FILES)
        job = agent.job(checksum)
        self.assertNotIn('RunAtLoad', job)
        self.assertNotIn('KeepAlive', job)
        self.assertEqual(job['Sockets']['GrillSpec']['SockNodeName'], '127.0.0.1')
        deployed = agent.runtime(checksum, create=True)
        (deployed / 'tools').chmod(0o700)
        (deployed / 'tools/ondemand.mjs').unlink()
        (deployed / 'tools/ondemand.mjs').write_text('throw Error()')
        with self.assertRaises(ValueError):
            agent.runtime(checksum)
        self.script.write_text('throw Error()')
        self.assertNotEqual(checksum, agent.digest(self.base, agent.FILES))
        self.assertEqual(subprocess.run(job['ProgramArguments']).returncode, 78)
        self.script.unlink()
        self.script.symlink_to(self.base / 'tools/chatgpt.mjs')
        with self.assertRaises(ValueError):
            agent.digest(self.base, agent.FILES)

    def test_plist_keeps_its_node(self):
        # Installing Node elsewhere later must not orphan the registered job.
        checksum = agent.digest(self.base, agent.FILES)
        self.plist.write_bytes(plistlib.dumps(agent.job(checksum, '/usr/local/bin/node-old')))
        self.plist.chmod(0o600)
        self.assertEqual(agent.existing(self.plist), checksum)
        with self.assertRaisesRegex(ValueError, 'Node 位置已改變'):
            agent.manage('status')
        self.assertEqual(agent.manage('uninstall'), '已解除註冊')
        self.assertFalse(self.plist.exists())

    def test_preserve_foreign_plist(self):
        self.plist.write_bytes(b'unrelated')
        self.plist.chmod(0o600)
        for action in ('uninstall', 'install', 'status'):
            with self.assertRaises((ValueError, agent.plistlib.InvalidFileException)):
                agent.manage(action)
            self.assertEqual(self.plist.read_bytes(), b'unrelated')

    def test_collision(self):
        with socket.socket() as sock:
            sock.bind(('127.0.0.1', self.port))
            with patch.object(agent, 'control', return_value=subprocess.CompletedProcess([], 113)):
                with self.assertRaises(OSError):
                    agent.manage('install')
        self.assertFalse(self.plist.exists())

    def test_other_service(self):
        with patch.object(agent, 'control', return_value=subprocess.CompletedProcess([], 0, 'path = other')):
            for action in ('uninstall', 'install'):
                with self.assertRaises(ValueError):
                    agent.manage(action)

    def test_bootstrap_rollback(self):
        with patch.object(agent, 'control', return_value=subprocess.CompletedProcess([], 113)):
            with self.assertRaisesRegex(ValueError, '未能註冊'):
                agent.manage('install')
        self.assertFalse(self.plist.exists())

    def test_bootstrap_timeout(self):
        absent = subprocess.CompletedProcess([], 113)
        with patch.object(agent, 'control', side_effect=[absent, subprocess.TimeoutExpired('test', 1), absent]):
            with self.assertRaises(subprocess.TimeoutExpired):
                agent.manage('install')
        self.assertFalse(self.plist.exists())

    def test_snapshot_isolation(self):
        checksum = agent.digest(self.base, agent.FILES)
        deployed = agent.runtime(checksum, create=True)
        self.script.write_text('throw Error()')
        self.assertEqual(agent.digest(deployed, agent.FILES), checksum)
        self.assertNotEqual(agent.digest(self.base, agent.FILES), checksum)
        self.plist.write_bytes(agent.plistlib.dumps(agent.job(checksum)))
        self.plist.chmod(0o600)
        with patch.object(agent, 'control', return_value=subprocess.CompletedProcess([], 113)):
            self.assertEqual(agent.manage('status'), '版本已改變，需更新註冊')
            self.assertRaises(ValueError, agent.manage, 'install')
            self.assertEqual(agent.manage('uninstall'), '已解除註冊')

    if LIVE:
        def test_real_launchd(self):
            # Use temporary app-data and plist directories. The source of
            # this test fixture stays in the checkout and no live job is modified.
            temp = tempfile.TemporaryDirectory(dir=Path.home()/'Library/LaunchAgents',
                                                prefix='.grill-test-')
            self.addCleanup(temp.cleanup)
            agent.AGENTS = Path(temp.name)
            self.plist = agent.AGENTS / (self.label + '.plist')
            private = tempfile.TemporaryDirectory(dir=Path.home()/'Library/Application Support',
                                                  prefix='.grill-test-')
            self.addCleanup(private.cleanup)
            agent.APP = Path(private.name) / 'GrillSpec'
            target = 'gui/' + str(os.getuid()) + '/' + self.label
            self.assertEqual(agent.control('print', target).returncode, 113)
            def cleanup():
                if agent.control('print', target).returncode == 0:
                    agent.control('bootout', target)
            self.addCleanup(cleanup)
            agent.manage('install')
            self.assertEqual(agent.manage('status'), '已待命')
            self.assertEqual(agent.manage('install'), '已註冊')
            pids = []
            for _ in range(2):
                start = time.monotonic()
                with socket.create_connection(('127.0.0.1', self.port), timeout=40) as client:
                    pid = int(client.recv(32))
                    pids.append(pid)
                    print('喚醒秒數', round(time.monotonic() - start, 3), flush=True)
                for attempt in range(30):
                    if agent.manage('status') == '已待命':
                        break
                    time.sleep(.1)
                self.assertEqual(agent.manage('status'), '已待命')
            self.assertNotEqual(*pids)
            print('不同服務 PID，兩次喚醒後均退出', pids)
            self.assertEqual(agent.manage('uninstall'), '已解除註冊')
            self.assertFalse(self.plist.exists())
            self.assertEqual(agent.control('print', target).returncode, 113)


if __name__ == '__main__':
    unittest.main(verbosity=2)
