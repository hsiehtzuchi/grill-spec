"""Register just the current user's on-demand, IPv4 loopback socket on macOS."""
import argparse
import inspect
import os
from pathlib import Path
import plistlib
import re
import shutil
import socket
import stat
import subprocess
import sys
import tempfile

APP = Path.home() / 'Library/Application Support/GrillSpec'
ROOT = Path(__file__).resolve().parents[1]
LABEL = 'io.github.grill-spec.ondemand'
PORT = 49734
AGENTS = Path.home() / 'Library/LaunchAgents'
NODE = shutil.which('node', path='/opt/homebrew/bin:/usr/local/bin')
FILES = ('tools/launch.py', 'tools/ondemand.mjs', 'tools/device.mjs', 'tools/relay.mjs',
         'tools/chatgpt.mjs', 'tools/provider.mjs', 'src/channel.mjs', 'src/rebuild.mjs')


def digest(root, names):
    import hashlib
    import os
    import stat
    h = hashlib.sha256()
    for name in names:
        path = root / name
        st = path.lstat()
        if (not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or st.st_mode & 0o022
                or st.st_nlink != 1 or path.resolve(strict=True) != path):
            raise ValueError('檔案來源或權限異常')
        h.update(name.encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
    return h.hexdigest()


def activate():
    # This code runs from the installed plist, never from the mutable checkout.
    import ctypes as c
    import os
    from pathlib import Path
    import socket
    import sys
    base, node, port, expected, *names = sys.argv[1:]
    root = Path(base)
    if digest(root, names) != expected:
        raise SystemExit(78)
    lib = c.CDLL(None)
    fetch = lib.launch_activate_socket
    fds = c.POINTER(c.c_int)()
    n = c.c_size_t()
    fetch.argtypes = [c.c_char_p, c.POINTER(type(fds)), c.POINTER(c.c_size_t)]
    if fetch(b'GrillSpec', c.byref(fds), c.byref(n)) != 0 or n.value != 1:
        raise SystemExit(78)
    fd = fds[0]
    lib.free(fds)
    with socket.socket(fileno=fd) as listener:
        if (listener.family != socket.AF_INET or listener.type != socket.SOCK_STREAM
                or listener.getsockname() != ('127.0.0.1', int(port))):
            raise SystemExit(78)
        if fd == 3:
            listener.detach()
        else:
            os.dup2(fd, 3)
    os.set_inheritable(3, True)
    os.umask(0o077)
    os.chdir(root)
    os.execve(node, [node, str(root / 'tools/ondemand.mjs')],
              {'HOME': str(Path.home()), 'PATH': '/usr/bin:/bin', 'LANG': 'en_US.UTF-8'})


def job(checksum, node=NODE):
    # Embed the verifier to pin its code as well as every imported local module.
    code = inspect.getsource(digest) + '\n' + inspect.getsource(activate) + '\nactivate()'
    return dict(Label=LABEL, ProgramArguments=['/usr/bin/python3', '-IB', '-S', '-c', code,
                str(APP / 'runtime' / checksum), node, str(PORT), checksum, *FILES],
                Sockets={'GrillSpec': dict(SockType='stream', SockFamily='IPv4',
                         SockNodeName='127.0.0.1', SockServiceName=str(PORT), SockPassive=True)},
                StandardOutPath='/dev/null', StandardErrorPath='/dev/null')


def runtime(checksum, create=False):
    store = APP / 'runtime'
    for folder in (APP, store):
        if create and not os.path.lexists(folder):
            folder.mkdir(mode=0o700)
        st = folder.lstat()
        if (not stat.S_ISDIR(st.st_mode) or st.st_uid != os.getuid()
                or stat.S_IMODE(st.st_mode) != 0o700 or folder.resolve(strict=True) != folder):
            raise ValueError('應用程式資料夾權限不符')
    destination = store / checksum
    if create and not os.path.lexists(destination):
        # launchd cannot read the removable disk. Publish a private, pinned
        # runtime only, never the project, credentials or frontend assets.
        with tempfile.TemporaryDirectory(dir=store) as tmp:
            stage = Path(tmp)
            for name in FILES:
                target = stage / name
                target.parent.mkdir(mode=0o700, exist_ok=True)
                target.write_bytes((ROOT / name).read_bytes())
                target.chmod(0o400)
            if digest(stage, FILES) != checksum:
                raise ValueError('發版過程中來源已改變')
            stage.rename(destination)
    if digest(destination, FILES) != checksum:
        raise ValueError('執行快照驗證失敗')
    return destination


def control(*args):
    return subprocess.run(['/bin/launchctl', *args], stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True, timeout=15)


def existing(plist, current_node=False):
    if not os.path.lexists(plist):
        return None
    st = plist.lstat()
    if (not stat.S_ISREG(st.st_mode) or st.st_uid != os.getuid() or st.st_nlink != 1
            or stat.S_IMODE(st.st_mode) != 0o600 or plist.resolve(strict=True) != plist):
        raise ValueError('保留非本工具的設定檔')
    saved = plistlib.loads(plist.read_bytes())
    args = saved.get('ProgramArguments', []) if isinstance(saved, dict) else []
    if (not isinstance(args, list) or len(args) < 9 or not isinstance(args[8], str)
            or not re.fullmatch('[a-f0-9]{64}', args[8]) or saved != job(args[8], args[6])):
        raise ValueError('設定不符，原檔保留')
    if current_node and args[6] != NODE:
        raise ValueError('Node 位置已改變，請先 uninstall 再 install')
    return args[8]


def manage(action):
    domain = 'gui/' + str(os.getuid())
    target = domain + '/' + LABEL
    plist = AGENTS / (LABEL + '.plist')
    AGENTS.mkdir(mode=0o755, exist_ok=True)
    if AGENTS.resolve(strict=True) != AGENTS or AGENTS.stat().st_uid != os.getuid():
        raise ValueError('LaunchAgents 位置異常')
    previous = existing(plist, action != 'uninstall')
    info = control('print', target)
    if info.returncode not in (0, 113):
        raise ValueError('無法確認使用者服務')
    loaded = info.returncode == 0
    if loaded and (not previous or 'path = ' + str(plist) not in
                   [line.strip() for line in info.stdout.splitlines()]):
        raise ValueError('服務名稱已被使用，保留現況')
    if action == 'uninstall':
        if loaded and control('bootout', target).returncode:
            raise ValueError('未能解除註冊，設定已保留')
        if previous and existing(plist) == previous:
            plist.unlink()
        return '已解除註冊'
    current = digest(ROOT, FILES)
    if action == 'status':
        if not previous:
            return '未安裝'
        runtime(previous)
        if previous != current:
            return '版本已改變，需更新註冊'
        if not loaded:
            return '已安裝，尚未載入'
        return '執行中' if 'state = running' in info.stdout else '已待命'
    if previous and current != previous:
        raise ValueError('舊版仍存在，請先解除原註冊')
    if loaded:
        runtime(current)
        return '已註冊'
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as probe:
        probe.bind(('127.0.0.1', PORT))
    runtime(current, create=True)
    if not previous:
        with tempfile.NamedTemporaryFile(dir=AGENTS) as file:
            plistlib.dump(job(current), file)
            file.flush()
            os.fsync(file.fileno())
            os.link(file.name, plist)
    try:
        if control('bootstrap', domain, str(plist)).returncode:
            raise ValueError('未能註冊使用者服務')
    except (OSError, subprocess.SubprocessError, ValueError):
        # A timed-out bootstrap may have succeeded. Never remove another job.
        if not previous and control('print', target).returncode == 113 and existing(plist) == current:
            plist.unlink()
        raise
    return '已註冊，等候本機請求'


if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['install', 'status', 'uninstall'])
    try:
        args = parser.parse_args()
        if os.getuid() == 0 or args.action == 'install' and not NODE:
            raise ValueError('需要一般使用者身分及 /opt/homebrew/bin 或 /usr/local/bin 的 Node')
        print(manage(args.action))
    except (ValueError, OSError, plistlib.InvalidFileException, subprocess.SubprocessError) as error:
        sys.exit(str(error) if type(error) is ValueError else '無法操作本機服務，請檢查檔案權限與連接埠。')
