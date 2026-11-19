import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, copyFileSync, writeFileSync, readFileSync, readdirSync, statSync, rmSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { tmpdir, homedir } from 'node:os'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))

/** Where the ESP-01S sketch lives inside the plugin. */
export const SKETCH_DIR = join(HERE, '..', 'firmware', 'esp01s')
/** Per-user firmware output (gitignored: it can contain baked credentials). */
export const BUILD_DIR = join(SKETCH_DIR, 'build')
/** ESP-01S: 1 MB flash, 80 MHz (kept for the old modules). */
export const FQBN = 'esp8266:esp8266:generic:eesz=1M,xtal=80'
/** ESP-12E / NodeMCU: 4 MB, own USB and 3.3 V regulator - the recommended carrier. */
export const FQBN_NODEMCU = 'esp8266:esp8266:nodemcuv2'
/** ESP32 DevKit (30 pin): hardware UART2 for the STM32, UART0 free for USB debug. */
export const FQBN_ESP32 = 'esp32:esp32:esp32'
/** ESP32-S3 (N16R8): 16 MB flash + 8 MB OPI PSRAM, native USB-OTG on GPIO19/20, three UARTs.
 *  esp_sr_16 分区表给应用 3 MB、给文件系统 6 MB（0x600000 @ 0x610000），全量缓存因此比 DevKit 大得多。
 *  注意 S3 的二级引导程序在 0x0（不是 0x1000）。 */
export const FQBN_ESP32S3 = 'esp32:esp32:esp32s3:FlashSize=16M,PSRAM=opi,PartitionScheme=esp_sr_16'
export const BOARDS = {
  /* linkModes 是这块板能跑哪些链路固件：ESP-01S 只有 1 MB Flash，装不下全量缓存（需要文件系统），
   * ESP-12E 有 4 MB，三种都放得下；ESP32 同理。 */
  /* spoolMaxBytes：这块板的镜像缓存能放多大。ESP32 的 spiffs 分区是 0x160000（1.4 MB）；
   * ESP-12E 的 4 MB 布局里文件系统只有 1 MB，留出元数据开销后取 896 KB。 */
  nodemcu: { label: 'ESP-12E / NodeMCU', fqbn: FQBN_NODEMCU, boardDefine: '', core: 'esp8266', linkModes: ['stream', 'block', 'spool'], spoolMaxBytes: 0xE0000 },
  esp01s: { label: 'ESP-01S', fqbn: FQBN, boardDefine: '-DBOARD_NODEMCU=0', core: 'esp8266', linkModes: ['stream'], spoolMaxBytes: 0 },
  esp32: { label: 'ESP32 DevKit (30 pin)', fqbn: FQBN_ESP32, boardDefine: '', core: 'esp32', linkModes: ['stream', 'block', 'spool'], spoolMaxBytes: 0x160000, bootloaderOffset: 0x1000, esptoolChip: 'esp32' },
  esp32s3: { label: 'ESP32-S3 (N16R8)', fqbn: FQBN_ESP32S3, boardDefine: '', core: 'esp32', linkModes: ['stream', 'block', 'spool'], spoolMaxBytes: 0x580000, bootloaderOffset: 0x0, esptoolChip: 'esp32s3' },
}

/** Which Arduino core a board id needs; the ESP32 uses its own core folder. */
export function corePresent(boardId) {
  const board = BOARDS[boardId] || BOARDS.nodemcu
  return board.core === 'esp32' ? findEsp32Core() : findEsp8266Core()
}

/** The Arduino IDE ships its own arduino-cli; a PATH install also works. */
const CLI_CANDIDATES = [
  'D:\\Arduino\\Arduino IDE\\resources\\app\\lib\\backend\\resources\\arduino-cli.exe',
  'C:\\Program Files\\Arduino IDE\\resources\\app\\lib\\backend\\resources\\arduino-cli.exe',
  join(process.env.LOCALAPPDATA || '', 'Programs', 'Arduino IDE', 'resources', 'app', 'lib', 'backend', 'resources', 'arduino-cli.exe'),
]

/** Locate arduino-cli: explicit path, then the known IDE bundle, then PATH. */
export function findArduinoCli(preferred = '') {
  const given = String(preferred || '').trim()
  /* 显式填了但不存在的路径不能悄悄换成别的：交给调用方如实报 ✗ */
  if (given) return existsSync(given) ? given : ''
  for (const candidate of CLI_CANDIDATES) if (candidate && existsSync(candidate)) return candidate
  return 'arduino-cli'
}

/** Arduino data dir: the IDE and the CLI share %LOCALAPPDATA%\Arduino15 on Windows. */
export function arduinoDataDir() {
  if (process.env.ARDUINO_DIRECTORIES_DATA) return process.env.ARDUINO_DIRECTORIES_DATA
  const local = process.env.LOCALAPPDATA || (process.platform === 'win32' ? join(homedir(), 'AppData', 'Local') : '')
  return local ? join(local, 'Arduino15') : ''
}

/** Installed ESP32 platform version, or '' when that core is missing. */
export function findEsp32Core() {
  const data = arduinoDataDir()
  if (!data) return ''
  const base = join(data, 'packages', 'esp32', 'hardware', 'esp32')
  try {
    const versions = readdirSync(base, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => entry.name)
      .sort()
    if (versions.length) return join(base, versions[versions.length - 1])
  } catch { /* not installed */ }
  return ''
}

/** Installed ESP8266 platform version, or '' when the core is missing. */
export function findEsp8266Core() {
  const data = arduinoDataDir()
  if (!data) return ''
  const hardware = join(data, 'packages', 'esp8266', 'hardware', 'esp8266')
  if (!existsSync(hardware)) return ''
  const versions = readdirSync(hardware).filter((name) => existsSync(join(hardware, name, 'platform.txt')))
  return versions.length ? join(hardware, versions.sort().pop()) : ''
}

/** Everything the panel needs to know before offering the "generate" button. */
export function firmwareToolchain(preferredCli = '', boardId = 'nodemcu') {
  const cli = findArduinoCli(preferredCli)
  const core = corePresent(boardId)
  const cliPath = cli === 'arduino-cli' ? '' : cli
  return {
    ok: Boolean(core) && Boolean(cliPath || whichOnPath('arduino-cli')),
    cli: cliPath || 'arduino-cli',
    core: core ? core.split(/[\\/]/).slice(-1)[0] : '',
    corePath: core,
    data: arduinoDataDir(),
    fqbn: (BOARDS[boardId] || BOARDS.nodemcu).fqbn,
    sketch: SKETCH_DIR,
    build: BUILD_DIR,
  }
}

function whichOnPath(name) {
  const pathEnv = process.env.PATH || process.env.Path || ''
  for (const dir of pathEnv.split(';')) {
    const candidate = join(dir, name + (process.platform === 'win32' ? '.exe' : ''))
    if (dir && existsSync(candidate)) return candidate
  }
  return ''
}

/** C string literal for a #define, with quotes and backslashes escaped. */
export function cString(value) {
  return '"' + String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"') + '"'
}

/** Baud rates the ESP pipe can use; a slower link is far more tolerant of loose wires. */
export const PIPE_BAUDS = [9600, 19200, 38400, 57600, 74880, 115200, 230400, 460800, 921600]

/** Link protocols between host and bridge. Only 'stream' exists so far; the firmware carries
 *  the selector so the other two can be implemented without re-signing the shape of this API. */
export const LINK_MODES = [
  { id: 'stream', label: '流式（主机驱动 AN3155）', define: 'LINK_MODE_STREAM', value: 1, implemented: true },
  { id: 'block', label: '块级 ACK（ESP 缓存一块并重试）', define: 'LINK_MODE_BLOCK', value: 2, implemented: true },
  { id: 'spool', label: '全量缓存（镜像存 ESP 后自烧）', define: 'LINK_MODE_SPOOL', value: 3, implemented: true },
]
export const LINK_MODE_DEFAULT = 'stream'

/** Which link modes a board can actually run (ESP-01S has 1 MB of flash, so stream only). */
export function linkModesFor(boardId) {
  const board = BOARDS[boardId] || BOARDS.nodemcu
  return board.linkModes || ['stream']
}

export const PIPE_BAUD_DEFAULT = 115200

/** Fallback spool limit when a board does not declare its own (see BOARDS[*].spoolMaxBytes). */
export const SPOOL_MAX_BYTES = 0x160000

/** The largest image a given board can cache for the spool mode (0 = unsupported). */
export function spoolMaxBytesFor(boardId) {
  const board = BOARDS[boardId] || BOARDS.nodemcu
  return typeof board.spoolMaxBytes === 'number' ? board.spoolMaxBytes : SPOOL_MAX_BYTES
}

/** The header the sketch includes when the panel baked credentials in. */
export function credentialsHeader(ssid, pass, baud, linkMode) {
  const value = Number(baud) > 0 ? Number(baud) : PIPE_BAUD_DEFAULT
  const mode = LINK_MODES.find((entry) => entry.id === linkMode) || LINK_MODES[0]
  return [
    '/* generated by dsh-stm32-toolchain - do not commit (contains the Wi-Fi password) */',
    '#pragma once',
    '#define WIFI_SSID ' + cString(ssid),
    '#define WIFI_PASS ' + cString(pass),
    '#define PIPE_BAUD ' + value,
    '#define LINK_MODE ' + mode.value,   /* 数值：wifi_creds.h 在宏定义之前被 include */
    '',
  ].join('\n')
}

function cliEnv() {
  const env = { ...process.env }
  const home = homedir()
  if (!env.USERPROFILE && home) env.USERPROFILE = home
  if (!env.HOME && home) env.HOME = home
  const data = arduinoDataDir()
  if (data && !env.ARDUINO_DIRECTORIES_DATA) env.ARDUINO_DIRECTORIES_DATA = data
  if (process.platform === 'win32') {
    if (!env.TEMP) env.TEMP = join(home, 'AppData', 'Local', 'Temp')
    if (!env.TMP) env.TMP = env.TEMP
    if (!env.LOCALAPPDATA) env.LOCALAPPDATA = join(home, 'AppData', 'Local')
    if (!env.ComSpec) env.ComSpec = 'C:\\Windows\\System32\\cmd.exe'
    if (!env.SystemRoot) env.SystemRoot = 'C:\\Windows'
  }
  return env
}

function run(command, args, options = {}) {
  return new Promise((resolve) => {
    const started = Date.now()
    const child = spawn(command, args, { windowsHide: true, env: cliEnv(), ...options })
    let out = ''
    let err = ''
    const timer = setTimeout(() => { try { child.kill() } catch { /* already gone */ } }, options.timeoutMs || 240000)
    child.stdout.on('data', (chunk) => { out += chunk })
    child.stderr.on('data', (chunk) => { err += chunk })
    child.on('error', (error) => {
      clearTimeout(timer)
      resolve({ ok: false, code: -1, out, err: String(error.message), elapsedMs: Date.now() - started })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ ok: code === 0, code, out, err, elapsedMs: Date.now() - started })
    })
  })
}

/**
 * Bake SSID/password into a fresh .bin.
 *
 * The credentials are written as a header inside a temporary copy of the sketch - they
 * never travel through a command line, so a password with quotes, spaces or '&' is safe.
 */
export async function generateFirmware(options = {}) {
  const ssid = String(options.ssid || '').trim()
  const pass = String(options.pass || '')
  if (!ssid) return { ok: false, error: 'Wi-Fi 名称不能为空' }
  if (ssid.length > 32) return { ok: false, error: 'Wi-Fi 名称最多 32 个字符' }
  if (pass.length > 63) return { ok: false, error: 'Wi-Fi 密码最多 63 个字符' }
  if (!existsSync(join(SKETCH_DIR, 'esp01s.ino'))) return { ok: false, error: '固件源码缺失: ' + SKETCH_DIR }

  const toolchain = firmwareToolchain(options.cli, options.board)
  if (!toolchain.ok) {
    return { ok: false, error: '缺少 Arduino 工具链（arduino-cli 或对应开发板核心未安装）', toolchain }
  }

  const board = BOARDS[options.board] || BOARDS.nodemcu
  const modes = board.linkModes || ['stream']
  const wantMode = LINK_MODES.some((entry) => entry.id === options.linkMode) ? options.linkMode : LINK_MODE_DEFAULT
  if (!modes.includes(wantMode)) {
    const names = modes.map((id) => (LINK_MODES.find((entry) => entry.id === id) || {}).label || id).join('、')
    throw new Error(board.label + ' 不支持「' + wantMode + '」链路（' +
      (wantMode === 'spool' ? '全量缓存需要文件系统与更大的 Flash，' : '') +
      '该板可用：' + names + '）')
  }
  const fqbn = options.eesz ? board.fqbn.replace(/eesz=[^,]+,/, 'eesz=' + String(options.eesz) + ',') : board.fqbn
  const work = mkdtempSync(join(tmpdir(), 'dsh-esp01s-'))
  const sketch = join(work, 'esp01s')
  mkdirSync(sketch, { recursive: true })
  copyFileSync(join(SKETCH_DIR, 'esp01s.ino'), join(sketch, 'esp01s.ino'))
  writeFileSync(join(sketch, 'wifi_creds.h'), credentialsHeader(ssid, pass, options.baud, options.linkMode), 'utf8')
  const outDir = join(work, 'build')

  const args = ['compile', '--fqbn', fqbn, '--output-dir', outDir]
  /* 每块板的缓存容量在编译时定死，固件里的 #I 校验与主机一致 */
  const defines = [
    board.boardDefine,
    '-DSPOOL_MAX_BYTES=' + (typeof board.spoolMaxBytes === 'number' ? board.spoolMaxBytes : SPOOL_MAX_BYTES) + 'UL',
    /* ESP8266 默认 256 字节接收缓冲装不下 258 字节的 AN3155 数据帧 → 加大会丢字节 */
    board.core === 'esp8266' ? '-DSERIAL_RX_BUFFER_SIZE=2048' : '',
  ]
    .filter(Boolean).join(' ')
  if (defines) args.push('--build-property', 'compiler.cpp.extra_flags=' + defines)
  args.push(sketch)
  const result = await run(toolchain.cli, args, { timeoutMs: options.timeoutMs || 300000 })

  let bin = ''
  let bytes = 0
  if (result.ok) {
    const produced = join(outDir, 'esp01s.ino.bin')
    if (existsSync(produced)) {
      mkdirSync(BUILD_DIR, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
      const boardId = BOARDS[options.board] ? options.board : 'nodemcu'
      const linkId = LINK_MODES.some((entry) => entry.id === options.linkMode) ? options.linkMode : 'stream'
      bin = join(BUILD_DIR, boardId + '-' + linkId + '-' + stamp + '.bin')
      copyFileSync(produced, bin)
      bytes = statSync(bin).size
    }
  }
  /* ESP32 needs bootloader + partition table + app at fixed offsets; keep the whole set. */
  let parts = []
  if (result.ok && (options.board === 'esp32' || (BOARDS[options.board] || {}).core === 'esp32')) {
    const outDir = join(work, 'build')
    /* ESP32 的二级引导程序在 0x1000，S3/C3 等在 0x0 */
    const bootOffset = typeof (BOARDS[options.board] || {}).bootloaderOffset === 'number' ? BOARDS[options.board].bootloaderOffset : 0x1000
    const wanted = [
      ['esp01s.ino.bootloader.bin', bootOffset],
      ['esp01s.ino.partitions.bin', 0x8000],
      ['boot_app0.bin', 0xe000],
      ['esp01s.ino.bin', 0x10000],
    ]
    const keep = bin ? bin.replace(/\.bin$/, '.parts') : join(BUILD_DIR, 'parts-' + Date.now())
    try {
      mkdirSync(keep, { recursive: true })
      /* boot_app0.bin 有时不在构建目录里，用核心自带的同一份（arduino-cli 也是这么取的） */
      const coreDir = findEsp32Core()
      for (const [name, offset] of wanted) {
        let source = join(outDir, name)
        if (!existsSync(source) && coreDir) source = join(coreDir, 'tools', 'partitions', name)
        if (!existsSync(source)) continue
        const target = join(keep, name)
        copyFileSync(source, target)
        parts.push({ file: target, offset })
      }
      if (parts.length && bin) {
        writeFileSync(bin + '.parts.json', JSON.stringify({ board: options.board, parts, at: Date.now() }, null, 1), 'utf8')
      }
    } catch { /* keep going: the app image alone still works after a first full flash */ }
  }
  try { rmSync(work, { recursive: true, force: true }) } catch { /* temp cleanup is best effort */ }

  const log = (result.out + result.err).split(/\r?\n/).filter((line) => line.trim()).join('\n')
  if (!result.ok) return { ok: false, error: '编译失败（见日志）', log, elapsedMs: result.elapsedMs, toolchain }
  if (!bin) return { ok: false, error: '编译完成但没有生成 .bin', log, elapsedMs: result.elapsedMs }
  return { ok: true, bin, bytes, parts, board: BOARDS[options.board] ? options.board : 'nodemcu', linkMode: options.linkMode || 'stream', ssid, elapsedMs: result.elapsedMs, log, toolchain: { cli: toolchain.cli, core: toolchain.core } }
}

/** Bundled python + esptool shipped by the ESP8266 core (used for detection only). */
export function espTools() {
  const core = findEsp8266Core()
  const data = arduinoDataDir()
  if (!core || !data) return { python: '', esptool: '' }
  const esptool = join(core, 'tools', 'esptool', 'esptool.py')
  const pyserial = join(core, 'tools', 'pyserial')
  const pythonRoot = join(data, 'packages', 'esp8266', 'tools', 'python3')
  let python = ''
  if (existsSync(pythonRoot)) {
    const versions = readdirSync(pythonRoot).sort()
    for (const version of versions) {
      const candidate = join(pythonRoot, version, 'python.exe')
      if (existsSync(candidate)) { python = candidate; break }
    }
  }
  return {
    python,
    esptool: existsSync(esptool) ? esptool : '',
    /* the module ships pyserial but does not install it for its own python */
    env: existsSync(pyserial) ? { ...process.env, PYTHONPATH: pyserial } : { ...process.env },
  }
}

/**
 * Ask the module what it is before blaming the sketch: flash_id reports the real size
 * (a 512 KB ESP-01 built for 1M puts the EEPROM sector past the end of flash and the
 * sketch crashes at boot - the classic "flashed fine, never runs" case).
 */
export async function detectEsp(options = {}) {
  const port = String(options.port || '').trim()
  if (!port) return { ok: false, error: '需要 ESP 的串口（USB-TTL），例如 COM5' }
  const { python, esptool, env } = espTools()
  if (!python || !esptool) return { ok: false, error: '找不到 esptool（ESP8266 核心未安装）' }

  const result = await run(python, [esptool, '--port', port, '--baud', '115200', '--before', 'default_reset', 'flash_id'], { timeoutMs: options.timeoutMs || 60000, env })
  const text = (result.out || '') + (result.err || '')
  const size = /Detected flash size:\s*([0-9A-Za-z]+)/i.exec(text)?.[1] || ''
  const chip = /Chip (?:is|type is)\s+([^\r\n]+)/i.exec(text)?.[1]?.trim() || ''
  const mac = /MAC:\s*([0-9a-f:]{17})/i.exec(text)?.[1] || ''
  const fqbnFor = { '1MB': '1M', '512KB': '512K', '2MB': '2M', '4MB': '4M' }[size.toUpperCase()] || ''
  return {
    ok: result.ok,
    port,
    chip,
    mac,
    flashSize: size,
    suggestedFqbn: fqbnFor ? 'esp8266:esp8266:generic:eesz=' + fqbnFor + ',xtal=80' : '',
    log: text.split(/\r?\n/).filter((line) => line.trim()).slice(-12).join('\n'),
    error: result.ok ? undefined : '读不到模块：GPIO0 要接地进烧录模式，或串口被占用/接错',
  }
}

/** Write a generated .bin to the ESP-01S (GPIO0 grounded at power-up). */
/** esptool shipped with the ESP32 core (a self-contained .exe). */
export function findEsp32Esptool() {
  const data = arduinoDataDir()
  if (!data) return ''
  const base = join(data, 'packages', 'esp32', 'tools', 'esptool_py')
  try {
    const versions = readdirSync(base).sort()
    for (const version of versions.reverse()) {
      const candidate = join(base, version, 'esptool.exe')
      if (existsSync(candidate)) return candidate
    }
  } catch { /* not installed */ }
  return ''
}

/** Best-effort chip identity on a port: "esp32" | "esp8266" | "" when it cannot be read. */
async function detectChipOnPort(port, toolchain) {
  const esptool = findEsp32Esptool()
  if (!esptool) return { chip: '', log: '' }
  const probe = await run(esptool, ['--port', port, '--before', 'default-reset', '--after', 'no-reset', 'flash-id'], { timeoutMs: 45000 })
  const text = (probe.out || '') + (probe.err || '')
  if (/ESP32/i.test(text)) return { chip: 'esp32', log: text.slice(-400) }
  if (/ESP8266/i.test(text)) return { chip: 'esp8266', log: text.slice(-400) }
  return { chip: '', log: text.slice(-400) }
}

export async function flashEsp(options = {}) {
  const port = String(options.port || '').trim()
  const bin = String(options.bin || '').trim()
  if (!port) return { ok: false, error: '需要串口（ESP 的 USB-TTL 口，例如 COM5）' }
  if (!bin || !existsSync(bin)) return { ok: false, error: '没有可烧的固件，先生成一次' }

  const toolchain = firmwareToolchain(options.cli)
  if (!toolchain.ok) return { ok: false, error: '缺少 Arduino 工具链', toolchain }

  /* 先问一下这个口上到底是什么芯片：把 ESP8266 的固件写进 ESP32（或反过来）会直接变砖。 */
  const detect = await detectChipOnPort(port, toolchain)
  const wantCore = (BOARDS[options.board] || {}).core === 'esp32' ? 'esp32' : 'esp8266'
  if (detect.chip && detect.chip !== wantCore) {
    return {
      ok: false,
      error: '串口 ' + port + ' 上是 ' + detect.chip.toUpperCase() + '，但选的是 ' + wantCore.toUpperCase() +
        ' 固件；换对板型或换对串口再烧（否则会把另一块板写成砖）',
      log: detect.log,
    }
  }

  /* arduino-cli upload wants a build directory holding the .bin plus its metadata. */
  /* ESP32: bootloader + partitions + app live at fixed offsets, so hand them to esptool. */
  if ((BOARDS[options.board] || {}).core === 'esp32') {
    const esptool = findEsp32Esptool()
    if (!esptool) return { ok: false, error: '没找到 esptool.exe（ESP32 核心未安装）' }
    const manifest = bin + '.parts.json'
    if (!existsSync(manifest)) {
      return { ok: false, error: '缺少 ESP32 分区文件：请先「生成固件」（会保存 bootloader/分区表/应用）' }
    }
    const { parts } = JSON.parse(readFileSync(manifest, 'utf8'))
    /* --chip 跟着板型走：S3 是 esp32s3，DevKit 是 esp32 */
    const chip = (BOARDS[options.board] || {}).esptoolChip || 'esp32'
    const args = ['--chip', chip, '-p', port, '-b', '460800', '--before', 'no-reset', '--after', 'hard-reset', 'write-flash']
    for (const part of parts) args.push('0x' + part.offset.toString(16), part.file)
    const upload = await run(esptool, args, { timeoutMs: 180000 })
    const log = (upload.out + upload.err).split(/\r?\n/).filter((line) => line.trim()).join('\n')
    if (!upload.ok || /Failed to connect|No serial data/i.test(upload.err || '')) {
      return { ok: false, error: 'ESP32 未进入下载模式：按住 BOOT，点一下 EN，松开 BOOT 再试', log, elapsedMs: upload.elapsedMs }
    }
    return { ok: true, port, bin, bytes: statSync(bin).size, elapsedMs: upload.elapsedMs, log }
  }

  /* ESP8266：直接用 esptool（和 ESP32 一样）。arduino-cli upload 在连不上芯片时仍返回 0，
   * 会把「根本没写进去」误报成成功——今天就是这样连续几次以为烧好了，其实一个字节都没写。 */
  const esptool = findEsp32Esptool()
  if (!esptool) return { ok: false, error: '没找到 esptool.exe：ESP32 核心未安装' }
  const args = [
    '--chip', 'esp8266', '-p', port, '-b', String(options.baud || 460800),
    '--before', 'default-reset', '--after', 'hard-reset', 'write-flash',
    '--flash-mode', 'dio', '--flash-freq', '40m', '--flash-size', '4MB', '0x0', bin,
  ]
  const upload = await run(esptool, args, { timeoutMs: options.timeoutMs || 180000 })
  const text = (upload.out || '') + (upload.err || '')
  const log = text.split(/\r?\n/).filter((line) => line.trim()).join('\n')   /* 全文，交给面板逐行打印 */
  const refused = /Failed to connect|fatal esptool\.py error|Timed out waiting for packet header|No serial data/i.test(text)
  if (!upload.ok || refused) {
    return {
      ok: false,
      error: 'ESP8266 未进入下载模式：把 GPIO0 接地（或按住 BOOT/FLASH），点一下 RST，再点「烧到 ESP」',
      log,
      elapsedMs: upload.elapsedMs,
    }
  }
  return { ok: true, port, bin, bytes: statSync(bin).size, elapsedMs: upload.elapsedMs, log }
}
