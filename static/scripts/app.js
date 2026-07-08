/**
 * 主应用模块
 * 整合所有其他模块，处理用户交互（画布编辑器核心）
 */
import { generateId, distance, isPointOnWire } from './utils.js';
import { createElement } from './elements.js';
import { calculateCircuit } from './circuit.js';
import { render } from './renderer.js';

// 全局变量
let canvas, ctx;
let elements = [];
let wires = [];
let selectedElement = null;
let selectedWire = null;
let selectedElements = []; // 多选状态下的选中元件数组
let isDragging = false;
let dragOffset = { x: 0, y: 0 };
let isDrawingWire = false;
let wireStart = null;
let gridEnabled = true;
let history = [];
let historyIndex = -1;
let currentTool = 'select'; // 选择工具、输入切换工具、删除工具
let isPlacingElement = false;
let currentElementToPlace = null;
let isMiddleClickCopy = false; // 中键复制后连续放置模式
let lastMiddleClickElement = null; // 最后中键复制的元件（用于连续放置）
let mousePos = { x: 0, y: 0 };
let isPanning = false;
let panOffset = { x: 0, y: 0 };
let canvasOffset = { x: 0, y: 0 };
let zoom = 1; // 缩放级别
let camera = { x: 0, y: 0 }; // 相机位置
let signalAnimation = null;
let isSignalAnimating = false;
let wireAnimationEnabled = true;
let isEditingComment = false; // 是否正在编辑注释
let commentTargetElement = null; // 当前正在编辑注释的元件
let lastClickedElement = null; // 最后点击的元件（用于区分拖动和点击）
let lastClickTime = 0; // 最后点击时间（用于区分单击和双击）
let dragStartPos = null; // 拖动开始时的鼠标位置

const GRID_SIZE = 20;

function snapToGrid(v) {
  return Math.round(v / GRID_SIZE) * GRID_SIZE;
}

/**
 * 同步网格背景与相机位置，使网格点与世界坐标对齐
 */
function syncGridToCamera() {
  const grid = document.getElementById('grid');
  if (!grid) return;
  const bgX = ((-camera.x * zoom) % GRID_SIZE + canvas.width % GRID_SIZE) % GRID_SIZE;
  const bgY = ((-camera.y * zoom) % GRID_SIZE + canvas.height % GRID_SIZE) % GRID_SIZE;
  grid.style.backgroundPosition = `${bgX}px ${bgY}px`;
}

const SIGNAL_ANIMATION_SETTINGS = {
  nodeEmitDelay: 60,
  nodeLightDelay: 80,
  wireBaseDelay: 60,
  wireSpeed: 1.2,
};

// 框选相关变量
let isSelecting = false; // 是否正在进行框选
let selectionStart = { x: 0, y: 0 }; // 框选起始位置
let selectionEnd = { x: 0, y: 0 }; // 框选结束位置

// 复制粘贴相关变量
let clipboardElements = []; // 剪贴板中的元件
let clipboardWires = []; // 剪贴板中的导线
let isPasting = false; // 是否正在粘贴模式
let pasteOffset = { x: 0, y: 0 }; // 粘贴偏移量

// 集体拖动相关变量
let isGroupDragging = false; // 是否正在集体拖动
let groupDragStart = { x: 0, y: 0 }; // 集体拖动起始位置
let groupDragOffsets = []; // 每个元件的拖动偏移量

let lastSaveTime = 0; // 上次保存到服务器的时间戳

// 模块保存相关
let savedModules = []; // 保存的模块列表
let isPlacingFunction = false; // 是否正在放置模块元件
let currentFunctionToPlace = null; // 当前要放置的模块
let isNameModalOpen = false; // 命名弹窗是否打开
let shouldCreateNewElement = true; // 是否应该创建新元件（用于防止点击工具栏时创建多个元件）

/**
 * 关闭弹窗（带动画）
 * @param {HTMLElement} modalElement - 弹窗 DOM 元素
 */
function closeModal(modalElement) {
  if (!modalElement || modalElement.classList.contains('closing')) return;
  // 先添加 .closing 类名（此时 .show 还在，元素可见 → 动画正常播放）
  modalElement.classList.add('closing');
  // 等动画播放完再清理类名（元素恢复不显示）
  setTimeout(() => {
    modalElement.classList.remove('show', 'closing');
  }, 300); // 匹配 CSS 过渡时长约 250 毫秒
}

/**
 * 初始化应用
 */
async function init() {
  canvas = document.getElementById('canvas');
  ctx = canvas.getContext('2d');
  resizeCanvas();

  // 从本地存储加载电路状态
  loadFromLocalStorage();

  // 事件监听
  window.addEventListener('mousemove', handleMouseMove); // 改为窗口对象监听，以支持鼠标在任何位置（包括覆盖层）
  window.addEventListener('mouseup', handleMouseUp);

  // 只添加一个鼠标按下事件监听器到画布
  canvas.addEventListener('mousedown', (e) => {
    // 阻止中键默认的滚动行为
    if (e.button === 1) {
      e.preventDefault();
    }
    handleMouseDown(e);
  });

  canvas.addEventListener('auxclick', handleMouseDown); // 支持中键点击
  // 阻止右键菜单（使用窗口对象监听确保捕获所有右键点击）
  window.addEventListener('contextmenu', handleContextMenu);
  // 添加滚轮缩放功能
  canvas.addEventListener('wheel', handleWheel);
  window.addEventListener('resize', resizeCanvas);

  // 定期从服务器同步状态（为了人工智能指令系统的实时性）
  setInterval(async () => {
    // 如果正在操作中，或者刚保存完（防止覆盖最新的本地改动），不从服务器加载
    const now = Date.now();
    if (
      !isDragging &&
      !isDrawingWire &&
      !isPlacingElement &&
      !isPanning &&
      !isSignalAnimating &&
      !isEditingComment &&
      now - lastSaveTime > 3000
    ) {
      await loadFromServer();
      await loadModulesFromServer(); // 动态加载模块列表，以响应人工智能的封装操作
    }
  }, 2000);

  // 辅助模块：设置工具状态
  function setTool(toolName, buttonId, statusText) {
    // 取消当前正在放置的元件
    if (isPlacingElement) {
      isPlacingElement = false;
      currentElementToPlace = null;
    }

    currentTool = toolName;
    document.getElementById('status-bar').textContent = statusText;
    // 重置所有按钮状态
    clearToolbarActive();
    document.getElementById(buttonId).classList.add('active');
  }

  // 辅助模块：添加元件
  function addElementButtonHandler(type) {
    return function (e) {
      console.log('addElementButtonHandler 被调用，type=', type, 'isPlacingElement=', isPlacingElement);

      // 立即取消当前的放置/粘贴状态
      isPlacingElement = false;
      isPasting = false;
      currentElementToPlace = null;
      isMiddleClickCopy = false; // 重置中键复制连续模式
      lastMiddleClickElement = null; // 重置最后复制的元件
      currentTool = 'place-' + type;

      // 创建元件并进入跟随模式
      addElement(type);

      // 保持对应的工具栏按钮高亮
      clearToolbarActive();
      switch (type) {
        case 'AND':
          document.getElementById('btn-and').classList.add('active');
          break;
        case 'OR':
          document.getElementById('btn-or').classList.add('active');
          break;
        case 'NOT':
          document.getElementById('btn-not').classList.add('active');
          break;
        case 'INPUT':
          document.getElementById('btn-input').classList.add('active');
          break;
        case 'OUTPUT':
          document.getElementById('btn-output').classList.add('active');
          break;
        case 'BYTE_INPUT':
          document.getElementById('btn-byte-input').classList.add('active');
          break;
        case 'BYTE_OUTPUT':
          document.getElementById('btn-byte-output').classList.add('active');
          break;
      }
      document.getElementById('status-bar').textContent = `点击画布放置 ${type} 元件`;
    };
  }

  // 工具栏按钮事件
  // 元件添加按钮
  document.getElementById('btn-and').addEventListener('click', addElementButtonHandler('AND'));
  document.getElementById('btn-or').addEventListener('click', addElementButtonHandler('OR'));
  document.getElementById('btn-not').addEventListener('click', addElementButtonHandler('NOT'));
  document.getElementById('btn-input').addEventListener('click', addElementButtonHandler('INPUT'));
  document.getElementById('btn-output').addEventListener('click', addElementButtonHandler('OUTPUT'));
  document.getElementById('btn-byte-input').addEventListener('click', addElementButtonHandler('BYTE_INPUT'));
  document.getElementById('btn-byte-output').addEventListener('click', addElementButtonHandler('BYTE_OUTPUT'));

  // 工具按钮
  document
    .getElementById('btn-select')
    .addEventListener('click', () => setTool('select', 'btn-select', '选择工具已激活'));
  document
    .getElementById('btn-input-toggle')
    .addEventListener('click', () => setTool('input-toggle', 'btn-input-toggle', '输入切换工具已激活'));
  document
    .getElementById('btn-delete')
    .addEventListener('click', () => setTool('delete', 'btn-delete', '删除工具已激活'));

  // 其他按钮
  document.getElementById('btn-grid').addEventListener('click', toggleGrid);
  document.getElementById('btn-undo').addEventListener('click', undo);
  document.getElementById('btn-redo').addEventListener('click', redo);
  document.getElementById('btn-clear').addEventListener('click', clearCircuit);
  document.getElementById('btn-wire-anim').addEventListener('click', function () {
    wireAnimationEnabled = !wireAnimationEnabled;
    this.classList.toggle('active', wireAnimationEnabled);
    document.getElementById('status-bar').textContent = wireAnimationEnabled ? '线路动画已开启' : '线路动画已关闭';
  });

  // Arduino 导出和端口选择
  const arduinoModal = document.getElementById('arduino-modal');
  const arduinoStatus = document.getElementById('arduino-status');
  const arduinoCode = document.getElementById('arduino-code');
  const arduinoPortSelect = document.getElementById('arduino-port-select');

  /** 检测板子并填充端口下拉框 */
  async function refreshBoardList() {
    try {
      const resp = await fetch('/api/detect-boards');
      const data = await resp.json();
      arduinoPortSelect.innerHTML = '<option value="">-- 自动检测 --</option>';
      if (data.boards && data.boards.length > 0) {
        for (const b of data.boards) {
          const opt = document.createElement('option');
          opt.value = b.address;
          opt.textContent = b.address + ' (' + (b.name || 'Unknown') + ')';
          arduinoPortSelect.appendChild(opt);
        }
      } else {
        arduinoPortSelect.innerHTML = '<option value="">未检测到板子（选择或自动检测）</option>';
      }
    } catch (e) {
      console.error('检测板子失败:', e);
    }
  }

  /** 生成 Arduino 代码（不编译上传） */
  async function generateArduinoCode() {
    const resp = await fetch('/api/export-arduino', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upload: false }),
    });
    return await resp.json();
  }

  /** 编译并上传 */
  async function compileAndUpload(port) {
    const resp = await fetch('/api/export-arduino', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ upload: true, port: port || '' }),
    });
    return await resp.json();
  }

  // ── 按钮：打开 Arduino 弹窗 ───────────────────────────────────────
  document.getElementById('btn-export-arduino').addEventListener('click', async function () {
    const statusBar = document.getElementById('status-bar');
    statusBar.textContent = '正在生成 Arduino 代码...';

    arduinoStatus.textContent = '⏳ 正在生成代码...';
    arduinoStatus.style.color = '#888';
    arduinoCode.textContent = '';
    arduinoModal.classList.remove('closing');
    arduinoModal.classList.add('show');

    // 并行: 生成代码 + 检测板子
    const [codeResult] = await Promise.all([
      generateArduinoCode(),
      refreshBoardList(),
    ]);

    if (codeResult.status === 'success') {
      arduinoStatus.textContent = '✅ 代码已生成，选择端口后点击「编译并上传」';
      arduinoStatus.style.color = '#4a9';
      statusBar.textContent = 'Arduino 代码已生成';
    } else {
      arduinoStatus.textContent = '❌ ' + (codeResult.message || '代码生成失败');
      arduinoStatus.style.color = '#e55';
      statusBar.textContent = 'Arduino 代码生成失败';
    }

    if (codeResult.sketch) {
      arduinoCode.textContent = codeResult.sketch;
    }
  });

  // ── 按钮：编译并上传 ────────────────────────────────────────────────
  document.getElementById('btn-arduino-upload').addEventListener('click', async function () {
    const port = arduinoPortSelect.value;
    const statusBar = document.getElementById('status-bar');

    arduinoStatus.textContent = '⏳ 正在编译并上传...';
    arduinoStatus.style.color = '#888';
    statusBar.textContent = 'Arduino 编译中...';

    const data = await compileAndUpload(port);

    if (data.status === 'success' && data.uploaded) {
      arduinoStatus.textContent = '✅ 编译并上传成功！（端口: ' + (data.port || port) + '）';
      arduinoStatus.style.color = '#4a9';
      statusBar.textContent = 'Arduino 编译上传成功';
    } else {
      const msg = data.message || '操作失败';
      arduinoStatus.textContent = '❌ ' + msg;
      arduinoStatus.style.color = '#e55';
      statusBar.textContent = 'Arduino 编译上传失败';
    }

    if (data.sketch) {
      arduinoCode.textContent = data.sketch;
    }
  });

  // ── 按钮：刷新端口 ─────────────────────────────────────────────────
  document.getElementById('btn-arduino-refresh').addEventListener('click', function () {
    refreshBoardList();
  });

  // ── Arduino 模态框控制 ──────────────────────────────────────────────
  document.getElementById('btn-arduino-close').addEventListener('click', () => {
    closeModal(arduinoModal);
  });
  arduinoModal.addEventListener('click', (e) => {
    if (e.target === arduinoModal) closeModal(arduinoModal);
  });
  document.getElementById('btn-arduino-copy').addEventListener('click', () => {
    navigator.clipboard.writeText(arduinoCode.textContent).catch(() => {});
  });
  document.getElementById('btn-arduino-download').addEventListener('click', () => {
    const blob = new Blob([arduinoCode.textContent], { type: 'text/plain' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'sketch.ino';
    a.click();
    URL.revokeObjectURL(url);
  });

  // 清除所有工具按钮的高亮（跳过动画开关这类独立切换按钮）
  function clearToolbarActive() {
    document.querySelectorAll('.toolbar button').forEach((btn) => {
      if (btn.id === 'btn-wire-anim') return;
      btn.classList.remove('active');
    });
  }

  // 初始化模块相关功能（触发后自动执行，不阻塞界面事件绑定）
  initModulePanel().catch((err) => console.error('initModulePanel 异常:', err));

  // 初始化注释功能
  initCommentModal();
  initByteValueModal();

  // 添加键盘事件监听器
  window.addEventListener('keydown', handleKeyDown);

  // 处理键盘按下事件
  function handleKeyDown(e) {
    // 如果焦点在文本输入框中（助手输入框、注释弹窗等），放行编辑快捷键
    const target = e.target;
    if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
      // Ctrl/Meta 修饰键组合快捷键（全选、复制、粘贴等）全部放行
      if (e.ctrlKey || e.metaKey) return;
      // 字节值输入框放行所有按键
      if (target.id === 'byte-value-input') return;
      // 只阻止数字键 1-0 切换工具
      if (e.key >= '0' && e.key <= '9') {
        e.preventDefault();
      }
      return;
    }

    // 如果命名弹窗打开，只允许退出键关闭弹窗
    if (isNameModalOpen) {
      if (e.key === 'Escape') {
        closeModal(document.getElementById('name-modal'));
        document.getElementById('function-name-input').value = '';
        isNameModalOpen = false;
      }
      return; // 屏蔽其他所有快捷键
    }

    // 如果注释弹窗打开，屏蔽快捷键（但放行输入框正常编辑）
    if (isEditingComment) {
      if (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') {
        return; // 放行正常输入
      }
      e.preventDefault();
      return;
    }

    // Ctrl+S 快捷键保存选中为模块
    if (e.ctrlKey && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (selectedElements.length > 0) {
        document.getElementById('name-modal').classList.remove('closing');
        document.getElementById('name-modal').classList.add('show');
        document.getElementById('function-name-input').value = '';
        document.getElementById('function-name-input').focus();
        isNameModalOpen = true;
      } else {
        document.getElementById('status-bar').textContent = '请先选中包含输入输出的模块';
      }
      return;
    }

    // Ctrl+D 快捷键删除选中的元件
    if (e.ctrlKey && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      deleteSelected();
      return;
    }

    // 删除键或退格键删除选中元件（支持批量）
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      if (selectedElements.length > 0) {
        deleteSelected();
      } else if (selectedElement) {
        // 单元件删除（复用批量删除函数的逻辑，但只删一个）
        wires = wires.filter(
          (wire) => wire.start.elementId !== selectedElement.id && wire.end.elementId !== selectedElement.id,
        );
        elements = elements.filter((el) => el.id !== selectedElement.id);
        selectedElement = null;
        selectedWire = null;
        saveState();
        elements = calculateCircuit(elements, wires);
        document.getElementById('status-bar').textContent = '元件已删除';
        render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
      }
      return;
    }

    // Ctrl+C 快捷键复制选中的元件
    if (e.ctrlKey && e.key.toLowerCase() === 'c') {
      e.preventDefault();
      copySelected();
      return;
    }

    // Ctrl+V 快捷键粘贴元件
    if (e.ctrlKey && e.key.toLowerCase() === 'v') {
      e.preventDefault();
      startPaste();
      return;
    }

    // Ctrl+A 快捷键全选
    if (e.ctrlKey && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      if (elements.length > 0) {
        selectedElements = [...elements];
        document.getElementById('status-bar').textContent = `已选中 ${selectedElements.length} 个元件`;
      } else {
        document.getElementById('status-bar').textContent = '没有元件可选择';
      }
      return;
    }

    // 退出键取消所有放置状态
    if (e.key === 'Escape') {
      // 取消粘贴模式
      if (isPasting) {
        isPasting = false;
        document.getElementById('status-bar').textContent = '已取消粘贴';
      }

      // 取消普通放置状态
      if (isPlacingElement) {
        isPlacingElement = false;
        currentElementToPlace = null;
        isMiddleClickCopy = false; // 清除中键复制连续模式
        lastMiddleClickElement = null; // 清除最后复制的元件
        currentTool = 'select';
        clearToolbarActive();
        document.getElementById('btn-select').classList.add('active');
        document.getElementById('status-bar').textContent = '已取消放置';
      }

      // 取消模块放置状态
      if (isPlacingFunction) {
        isPlacingFunction = false;
        currentFunctionToPlace = null;
        restoreModulePanelEvents();
        document.getElementById('status-bar').textContent = '已取消放置模块';
      }

      return;
    }

    // 检查是否按下了数字键
    switch (e.key) {
      case '1':
        document.getElementById('btn-select').click();
        break;
      case '2':
        document.getElementById('btn-input-toggle').click();
        break;
      case '3':
        document.getElementById('btn-and').click();
        break;
      case '4':
        document.getElementById('btn-or').click();
        break;
      case '5':
        document.getElementById('btn-not').click();
        break;
      case '6':
        document.getElementById('btn-input').click();
        break;
      case '7':
        document.getElementById('btn-output').click();
        break;
      case '8':
        document.getElementById('btn-byte-input').click();
        break;
      case '9':
        document.getElementById('btn-byte-output').click();
        break;
      case '0':
        document.getElementById('btn-delete').click();
        break;
      case 'z':
        if (e.ctrlKey) {
          undo();
        }
        break;
      case 'y':
        if (e.ctrlKey) {
          redo();
        }
        break;

    }
  }

  // 从服务器加载电路状态（延迟到界面事件绑定之后，防止网络挂起阻塞工具栏）
  await loadFromServer();

  // 初始化历史记录
  saveState();

  // 保存初始状态
  // 同步网格与相机
  syncGridToCamera();

  saveState();

  // 开始渲染循环
  render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
}

/**
 * 调整画布大小
 */
function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  syncGridToCamera();
  render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
}

function isElementOverlappingAt(element, x, y, excludedIds = new Set(), extraElements = []) {
  const padding = 12;
  const left = x - padding;
  const right = x + element.width + padding;
  const top = y - padding;
  const bottom = y + element.height + padding;
  const targets = [...elements, ...extraElements];

  for (const other of targets) {
    if (!other) continue;
    if (excludedIds.has(other.id)) continue;
    const otherLeft = other.x;
    const otherRight = other.x + other.width;
    const otherTop = other.y;
    const otherBottom = other.y + other.height;
    if (left < otherRight && right > otherLeft && top < otherBottom && bottom > otherTop) {
      return true;
    }
  }
  return false;
}

function findNonOverlappingPosition(element, desiredX, desiredY, excludedIds = new Set(), extraElements = []) {
  if (!isElementOverlappingAt(element, desiredX, desiredY, excludedIds, extraElements)) {
    return { x: desiredX, y: desiredY };
  }

  const step = 20;
  const maxRing = 30;

  for (let ring = 1; ring <= maxRing; ring++) {
    const radius = ring * step;
    const points = Math.max(12, ring * 10);
    for (let i = 0; i < points; i++) {
      const angle = (Math.PI * 2 * i) / points;
      const candidateX = desiredX + Math.round((Math.cos(angle) * radius) / step) * step;
      const candidateY = desiredY + Math.round((Math.sin(angle) * radius) / step) * step;
      if (!isElementOverlappingAt(element, candidateX, candidateY, excludedIds, extraElements)) {
        return { x: candidateX, y: candidateY };
      }
    }
  }

  return { x: desiredX, y: desiredY };
}

function moveElementWithAutoSeparation(element, desiredX, desiredY, excludedIds = new Set(), extraElements = []) {
  const position = findNonOverlappingPosition(element, desiredX, desiredY, excludedIds, extraElements);
  element.x = position.x;
  element.y = position.y;
}

function updateWiresForElementPosition(element) {
  for (const wire of wires) {
    if (wire.start.elementId === element.id) {
      const port = wire.start.isInput
        ? element.inputs.find((p) => p.id === wire.start.portId)
        : element.outputs.find((p) => p.id === wire.start.portId);
      if (port) {
        wire.start.x = element.x + port.x;
        wire.start.y = element.y + port.y;
      }
    }
    if (wire.end.elementId === element.id) {
      const port = wire.end.isInput
        ? element.inputs.find((p) => p.id === wire.end.portId)
        : element.outputs.find((p) => p.id === wire.end.portId);
      if (port) {
        wire.end.x = element.x + port.x;
        wire.end.y = element.y + port.y;
      }
    }
  }
}

function resolveGroupOverlapAfterMove(groupElements) {
  const groupIds = new Set(groupElements.map((el) => el.id));
  const others = elements.filter((el) => !groupIds.has(el.id));
  const step = 20;
  const maxRing = 24;
  const basePositions = groupElements.map((el) => ({ element: el, x: el.x, y: el.y }));

  const hasOverlapAtOffset = (offsetX, offsetY) => {
    for (const item of basePositions) {
      const testElement = item.element;
      const testX = item.x + offsetX;
      const testY = item.y + offsetY;
      if (isElementOverlappingAt(testElement, testX, testY, groupIds, others)) {
        return true;
      }
    }
    return false;
  };

  if (!hasOverlapAtOffset(0, 0)) {
    return;
  }

  for (let ring = 1; ring <= maxRing; ring++) {
    const radius = ring * step;
    const points = Math.max(12, ring * 10);
    for (let i = 0; i < points; i++) {
      const angle = (Math.PI * 2 * i) / points;
      const offsetX = Math.round((Math.cos(angle) * radius) / step) * step;
      const offsetY = Math.round((Math.sin(angle) * radius) / step) * step;
      if (hasOverlapAtOffset(offsetX, offsetY)) continue;
      for (const item of basePositions) {
        item.element.x = item.x + offsetX;
        item.element.y = item.y + offsetY;
        updateWiresForElementPosition(item.element);
      }
      return;
    }
  }
}

/**
 * 添加元件
 * @param {string} type - 元件类型
 */
function addElement(type) {
  // 计算鼠标在世界坐标系中的位置
  const rect = canvas.getBoundingClientRect();
  const mouseX = mousePos.x;
  const mouseY = mousePos.y;
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  // 创建临时元素
  const element = createElement(type, worldX, worldY);
  if (element) {
    const desiredX = snapToGrid(worldX - element.width / 2);
    const desiredY = snapToGrid(worldY - element.height / 2);
    moveElementWithAutoSeparation(element, desiredX, desiredY);
    currentElementToPlace = element;
    isPlacingElement = true;
    document.getElementById('status-bar').textContent = '请点击鼠标左键放置元件';
  }
}

/**
 * 为中键连续复制创建新元件
 * @param {object} sourceElement - 源元件
 * @param {number} x - x坐标
 * @param {number} y - y坐标
 * @returns {object|null} 新的元件
 */
function createElementForMiddleClickCopy(sourceElement, x, y) {
  let newElement;
  if (sourceElement.type === 'FUNCTION') {
    newElement = createElement('FUNCTION', x, y, {
      name: sourceElement.name,
      functionElements: JSON.parse(JSON.stringify(sourceElement.moduleData.elements)),
      functionWires: JSON.parse(JSON.stringify(sourceElement.moduleData.wires)),
      inputElements: JSON.parse(JSON.stringify(sourceElement.moduleData.inputElementIds)),
      outputElements: JSON.parse(JSON.stringify(sourceElement.moduleData.outputElementIds)),
    });

    if (newElement) {
      // 使用与源元件相同的大小
      newElement.width = sourceElement.width;
      newElement.height = sourceElement.height;

      // 调整端口位置
      for (let i = 0; i < newElement.inputs.length; i++) {
        if (sourceElement.inputs[i]) {
          newElement.inputs[i].x = sourceElement.inputs[i].x;
          newElement.inputs[i].y = sourceElement.inputs[i].y;
        }
      }
      for (let i = 0; i < newElement.outputs.length; i++) {
        if (sourceElement.outputs[i]) {
          newElement.outputs[i].x = sourceElement.outputs[i].x;
          newElement.outputs[i].y = sourceElement.outputs[i].y;
        }
      }
    }
  } else {
    newElement = createElement(sourceElement.type, x, y);

    if (newElement) {
      if (sourceElement.type === 'INPUT') {
        newElement.state = sourceElement.state;
      }

      // 使用与源元件相同的大小
      newElement.width = sourceElement.width;
      newElement.height = sourceElement.height;

      // 调整端口位置
      for (let i = 0; i < newElement.inputs.length; i++) {
        if (sourceElement.inputs[i]) {
          newElement.inputs[i].x = sourceElement.inputs[i].x;
          newElement.inputs[i].y = sourceElement.inputs[i].y;
        }
      }
      for (let i = 0; i < newElement.outputs.length; i++) {
        if (sourceElement.outputs[i]) {
          newElement.outputs[i].x = sourceElement.outputs[i].x;
          newElement.outputs[i].y = sourceElement.outputs[i].y;
        }
      }
    }
  }

  if (newElement) {
    const desiredX = x - newElement.width / 2;
    const desiredY = y - newElement.height / 2;
    moveElementWithAutoSeparation(newElement, desiredX, desiredY);
    return newElement;
  }
  return null;
}

/**
 * 复制元素 - 使用跟随鼠标模式
 * @param {object} sourceElement - 要复制的源元素
 */
function duplicateElement(sourceElement) {
  // 计算鼠标在世界坐标系中的位置
  const rect = canvas.getBoundingClientRect();
  const mouseX = mousePos.x;
  const mouseY = mousePos.y;
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  // 创建临时元素，位置在鼠标附近
  let newElement;
  if (sourceElement.type === 'FUNCTION') {
    // 模块元件需要特殊处理
    newElement = createElement('FUNCTION', worldX, worldY, {
      name: sourceElement.name,
      functionElements: JSON.parse(JSON.stringify(sourceElement.moduleData.elements)),
      functionWires: JSON.parse(JSON.stringify(sourceElement.moduleData.wires)),
      inputElements: JSON.parse(JSON.stringify(sourceElement.moduleData.inputElementIds)),
      outputElements: JSON.parse(JSON.stringify(sourceElement.moduleData.outputElementIds)),
    });

    if (newElement) {
      // 使用与源元件相同的大小
      newElement.width = sourceElement.width;
      newElement.height = sourceElement.height;

      // 调整端口位置
      for (let i = 0; i < newElement.inputs.length; i++) {
        if (sourceElement.inputs[i]) {
          newElement.inputs[i].x = sourceElement.inputs[i].x;
          newElement.inputs[i].y = sourceElement.inputs[i].y;
        }
      }
      for (let i = 0; i < newElement.outputs.length; i++) {
        if (sourceElement.outputs[i]) {
          newElement.outputs[i].x = sourceElement.outputs[i].x;
          newElement.outputs[i].y = sourceElement.outputs[i].y;
        }
      }
    }
  } else {
    newElement = createElement(sourceElement.type, worldX, worldY);

    if (newElement) {
      // 复制状态（对于输入元件）
      if (sourceElement.type === 'INPUT') {
        newElement.state = sourceElement.state;
      }

      // 使用与源元件相同的大小
      newElement.width = sourceElement.width;
      newElement.height = sourceElement.height;

      // 调整端口位置
      for (let i = 0; i < newElement.inputs.length; i++) {
        if (sourceElement.inputs[i]) {
          newElement.inputs[i].x = sourceElement.inputs[i].x;
          newElement.inputs[i].y = sourceElement.inputs[i].y;
        }
      }
      for (let i = 0; i < newElement.outputs.length; i++) {
        if (sourceElement.outputs[i]) {
          newElement.outputs[i].x = sourceElement.outputs[i].x;
          newElement.outputs[i].y = sourceElement.outputs[i].y;
        }
      }
    }
  }

  if (newElement) {
    const desiredX = worldX - newElement.width / 2;
    const desiredY = worldY - newElement.height / 2;
    moveElementWithAutoSeparation(newElement, desiredX, desiredY);

    // 设置为正在放置状态，跟随鼠标
    currentElementToPlace = newElement;
    isPlacingElement = true;
    isMiddleClickCopy = true; // 标记为中键复制连续放置模式
    lastMiddleClickElement = sourceElement; // 记住复制的源元件
    document.getElementById('status-bar').textContent = '中键复制成功，中键放置，ESC取消';

    return newElement;
  }
  return null;
}

function takeCircuitStateSnapshot() {
  const elementStates = new Map();
  for (const el of elements) {
    elementStates.set(el.id, !!el.state);
  }
  const wireStates = new Map();
  for (const wire of wires) {
    wireStates.set(wire.id, !!wire.state);
  }
  return { elementStates, wireStates };
}

function applyCircuitStateSnapshot(snapshot) {
  if (!snapshot) return;
  for (const el of elements) {
    const v = snapshot.elementStates.get(el.id);
    if (v !== undefined) el.state = v;
  }
  for (const wire of wires) {
    const v = snapshot.wireStates.get(wire.id);
    if (v !== undefined) wire.state = v;
  }
}

function getWireFlowInfo(wire) {
  if (!wire?.start?.elementId || !wire?.end?.elementId) return null;

  const startIsOutput = !wire.start.isInput;
  const endIsOutput = !wire.end.isInput;

  if (startIsOutput && wire.end.isInput) {
    return {
      wireId: wire.id,
      fromElementId: wire.start.elementId,
      toElementId: wire.end.elementId,
      fromX: wire.start.x,
      fromY: wire.start.y,
      toX: wire.end.x,
      toY: wire.end.y,
    };
  }

  if (endIsOutput && wire.start.isInput) {
    return {
      wireId: wire.id,
      fromElementId: wire.end.elementId,
      toElementId: wire.start.elementId,
      fromX: wire.end.x,
      fromY: wire.end.y,
      toX: wire.start.x,
      toY: wire.start.y,
    };
  }

  if (startIsOutput && endIsOutput) {
    return {
      wireId: wire.id,
      fromElementId: wire.start.elementId,
      toElementId: wire.end.elementId,
      fromX: wire.start.x,
      fromY: wire.start.y,
      toX: wire.end.x,
      toY: wire.end.y,
    };
  }

  return {
    wireId: wire.id,
    fromElementId: wire.start.elementId,
    toElementId: wire.end.elementId,
    fromX: wire.start.x,
    fromY: wire.start.y,
    toX: wire.end.x,
    toY: wire.end.y,
  };
}

function buildSignalAnimation(sourceElementId, beforeSnapshot, targetSnapshot) {
  const startTime = performance.now();

  const elementById = new Map();
  for (const el of elements) {
    elementById.set(el.id, el);
  }
  const wireById = new Map();
  for (const wire of wires) {
    wireById.set(wire.id, wire);
  }

  const outgoing = new Map();
  const directedWires = [];
  const changedWireStates = new Map();
  const changedElementStates = new Map();

  for (const el of elements) {
    const beforeValue = beforeSnapshot.elementStates.get(el.id) || false;
    const afterValue = targetSnapshot.elementStates.get(el.id) || false;
    changedElementStates.set(el.id, beforeValue !== afterValue);
  }
  for (const wire of wires) {
    const info = getWireFlowInfo(wire);
    if (!info) continue;
    const beforeValue = beforeSnapshot.wireStates.get(info.wireId) || false;
    const afterValue = targetSnapshot.wireStates.get(info.wireId) || false;
    const isChanged = beforeValue !== afterValue;
    changedWireStates.set(info.wireId, isChanged);
    if (!isChanged) continue;
    directedWires.push(info);
    if (!outgoing.has(info.fromElementId)) outgoing.set(info.fromElementId, []);
    outgoing.get(info.fromElementId).push(info);
  }

  const switchTimes = new Map();
  for (const el of elements) {
    switchTimes.set(el.id, Infinity);
  }
  switchTimes.set(sourceElementId, 0);

  const visited = new Set();
  while (true) {
    let currentId = null;
    let currentTime = Infinity;
    for (const [id, t] of switchTimes) {
      if (visited.has(id)) continue;
      if (t < currentTime) {
        currentTime = t;
        currentId = id;
      }
    }
    if (currentId === null || currentTime === Infinity) break;
    visited.add(currentId);

    const outs = outgoing.get(currentId) || [];
    for (const info of outs) {
      const length = distance(info.fromX, info.fromY, info.toX, info.toY);
      const travel = SIGNAL_ANIMATION_SETTINGS.wireBaseDelay + length / SIGNAL_ANIMATION_SETTINGS.wireSpeed;
      const nextTime =
        currentTime + SIGNAL_ANIMATION_SETTINGS.nodeEmitDelay + travel + SIGNAL_ANIMATION_SETTINGS.nodeLightDelay;
      if (nextTime < (switchTimes.get(info.toElementId) || Infinity)) {
        switchTimes.set(info.toElementId, nextTime);
      }
    }
  }

  const elementEvents = [];
  for (const [id, t] of switchTimes) {
    if (t === Infinity) continue;
    if (id === sourceElementId || changedElementStates.get(id)) {
      elementEvents.push({ id, time: t });
    }
  }
  elementEvents.sort((a, b) => a.time - b.time);

  const wireTravels = [];
  const wireEvents = [];
  let endTime = 0;

  for (const info of directedWires) {
    const fromTime = switchTimes.get(info.fromElementId);
    if (fromTime === undefined || fromTime === Infinity) continue;
    const startOffset = fromTime + SIGNAL_ANIMATION_SETTINGS.nodeEmitDelay;
    const length = distance(info.fromX, info.fromY, info.toX, info.toY);
    const duration = SIGNAL_ANIMATION_SETTINGS.wireBaseDelay + length / SIGNAL_ANIMATION_SETTINGS.wireSpeed;
    const endOffset = startOffset + duration;

    const targetWireState = targetSnapshot.wireStates.get(info.wireId) || false;
    const color = targetWireState ? '#00ff66' : '#ff2244';

    wireTravels.push({
      wireId: info.wireId,
      fromX: info.fromX,
      fromY: info.fromY,
      toX: info.toX,
      toY: info.toY,
      startOffset,
      duration,
      color,
    });

    wireEvents.push({ id: info.wireId, time: endOffset });
    endTime = Math.max(endTime, endOffset);
  }

  for (const ev of elementEvents) {
    endTime = Math.max(endTime, ev.time);
  }

  wireEvents.sort((a, b) => a.time - b.time);

  return {
    active: true,
    startTime,
    endTime: endTime + 200,
    elementEvents,
    wireEvents,
    elementIndex: 0,
    wireIndex: 0,
    elementById,
    wireById,
    targetElementStates: targetSnapshot.elementStates,
    targetWireStates: targetSnapshot.wireStates,
    changedWireStates,
    changedElementStates,
    wireTravels,
  };
}

function completeSignalAnimation() {
  if (!signalAnimation) return;
  for (const [id, state] of signalAnimation.targetElementStates) {
    const el = signalAnimation.elementById.get(id);
    if (el) el.state = state;
  }
  for (const [id, state] of signalAnimation.targetWireStates) {
    const wire = signalAnimation.wireById.get(id);
    if (wire) wire.state = state;
  }
  signalAnimation.active = false;
  signalAnimation = null;
  isSignalAnimating = false;
}

function updateSignalAnimation(now) {
  if (!signalAnimation || !signalAnimation.active) return;
  const t = now - signalAnimation.startTime;

  while (
    signalAnimation.elementIndex < signalAnimation.elementEvents.length &&
    t >= signalAnimation.elementEvents[signalAnimation.elementIndex].time
  ) {
    const id = signalAnimation.elementEvents[signalAnimation.elementIndex].id;
    const el = signalAnimation.elementById.get(id);
    if (el) el.state = signalAnimation.targetElementStates.get(id) || false;
    signalAnimation.elementIndex++;
  }

  while (
    signalAnimation.wireIndex < signalAnimation.wireEvents.length &&
    t >= signalAnimation.wireEvents[signalAnimation.wireIndex].time
  ) {
    const id = signalAnimation.wireEvents[signalAnimation.wireIndex].id;
    const wire = signalAnimation.wireById.get(id);
    if (wire) wire.state = signalAnimation.targetWireStates.get(id) || false;
    signalAnimation.wireIndex++;
  }

  if (t >= signalAnimation.endTime) {
    completeSignalAnimation();
  }
}

/**
 * 处理鼠标按下事件
 * @param {MouseEvent} e - 鼠标事件
 */
function handleContextMenu(e) {
  e.preventDefault();
}

function handleMouseDown(e) {
  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  // 计算鼠标在世界坐标系中的位置
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  if (isSignalAnimating) {
    completeSignalAnimation();
  }

  // 右键点击 - 始终启动拖动屏幕（无论点击哪里）
  // 只有鼠标按下事件会触发拖动，辅助点击事件不会
  if (e.button === 2 && e.type === 'mousedown') {
    e.preventDefault(); // 阻止默认右键菜单

    // 先检查是否点击了元件
    let clickedElement = null;
    for (const element of elements) {
      if (
        worldX >= element.x &&
        worldX <= element.x + element.width &&
        worldY >= element.y &&
        worldY <= element.y + element.height
      ) {
        clickedElement = element;
        break;
      }
    }

    if (clickedElement) {
      // 右键点击了元件
      const targetElement = elements.find((el) => el.id === clickedElement.id);
      if (!targetElement) return;

      // 字节输入器：显示字节值设置弹窗
      if (targetElement.type === 'BYTE_INPUT') {
        selectedElement = targetElement;
        selectedWire = null;
        selectedElements = [];
        showByteValueModal(targetElement);
        render( ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera, );
        return;
      }

      // 其他元件：显示注释输入框
      selectedElement = targetElement;
      selectedWire = null;
      selectedElements = [];
      showCommentModal(targetElement);
      render(
        ctx,
        elements,
        wires,
        selectedElement,
        selectedWire,
        null,
        selectedElements,
        [],
        null,
        false,
        zoom,
        camera,
      );
      return;
    }

    // 否则启动拖动屏幕
    isPanning = true;
    isSelecting = false; // 确保不会同时触发框选
    panOffset = { x: mouseX, y: mouseY };
    document.getElementById('status-bar').textContent = '正在拖动屏幕...';
    console.log('右键按下, 启动拖动屏幕, isPanning=true');
    return;
  }

  // 如果是辅助点击事件且是右键，不执行后续逻辑（防止拖动被重新触发）
  if (e.type === 'auxclick' && e.button === 2) {
    return;
  }

  // 如果不是左键且不是辅助点击事件（用于中键点击），则不处理后续逻辑
  if (e.button !== 0 && e.type !== 'auxclick') {
    return;
  }

  console.log('handleMouseDown:', {
    isPlacingElement,
    isPlacingFunction,
    isPasting,
    button: e.button,
    target: e.target?.id,
  });

  // 如果点击的是工具栏按钮，不处理
  const target = e.target || e.srcElement;
  if (target && target.closest && target.closest('.toolbar')) {
    console.log('点击的是工具栏按钮，跳过');
    return;
  }

  // 如果处于任何放置状态，阻止事件冒泡
  if (isPlacingElement || isPlacingFunction || isPasting) {
    e.stopPropagation();
  }

  // 重置是否创建新元件标记
  shouldCreateNewElement = true;

  // 如果正在放置模块元件
  if (isPlacingFunction && currentFunctionToPlace && e.button === 0) {
    // 检查点击是否在画布上（不在工具栏等其他界面元素上）
    const target = e.target || e.srcElement;
    if (target && target.id === 'canvas') {
      currentFunctionToPlace.x = snapToGrid(currentFunctionToPlace.x);
      currentFunctionToPlace.y = snapToGrid(currentFunctionToPlace.y);
      moveElementWithAutoSeparation(currentFunctionToPlace, currentFunctionToPlace.x, currentFunctionToPlace.y);
      elements.push(currentFunctionToPlace);
      saveState();
      isPlacingFunction = false;
      currentFunctionToPlace = null;
      // 恢复模块面板的点击事件
      restoreModulePanelEvents();
      document.getElementById('status-bar').textContent = '模块元件已放置';
      elements = calculateCircuit(elements, wires);
      render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    } else {
      // 点击的不是画布，取消放置状态，但不创建新元件
      shouldCreateNewElement = false;
      isPlacingFunction = false;
      currentFunctionToPlace = null;
    }
    return;
  }

  // 如果正在粘贴模式，左键点击执行粘贴
  if (isPasting && e.button === 0) {
    // 检查点击是否在画布上
    const target = e.target || e.srcElement;
    if (target && target.id === 'canvas') {
      console.log('执行粘贴');
      executePaste();
    } else {
      // 点击不在画布上，取消粘贴状态，但不创建新元件
      shouldCreateNewElement = false;
      isPasting = false;
    }
    return;
  }

  // 如果正在放置元素（点击工具栏按钮后），检查点击目标
  if (isPlacingElement && e.button === 0) {
    const target = e.target || e.srcElement;
    if (target && target.id === 'canvas') {
      const elementToPlace = currentElementToPlace;
      elementToPlace.x = snapToGrid(elementToPlace.x);
      elementToPlace.y = snapToGrid(elementToPlace.y);
      moveElementWithAutoSeparation(elementToPlace, elementToPlace.x, elementToPlace.y);
      elements.push(elementToPlace);
      saveState();
      isPlacingElement = false;
      currentElementToPlace = null;
      currentTool = 'select';
      clearToolbarActive();
      document.getElementById('btn-select').classList.add('active');
      elements = calculateCircuit(elements, wires);
      document.getElementById('status-bar').textContent = `${elementToPlace.type} 元件已放置`;
      render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    } else {
      // 点击的不是画布（可能是工具栏按钮），取消当前放置状态，但不创建新元件
      shouldCreateNewElement = false;
      isPlacingElement = false;
      currentElementToPlace = null;
    }
    return;
  }

  // 如果正在放置元素（仅用于中键复制后的跟随鼠标，不拦截左键点击）
  // 注意：这里不提前返回，让左键点击可以继续执行其他逻辑（选择、拖拽等）

  // 检查是否点击了端口
  for (const element of elements) {
    for (const input of element.inputs) {
      const portX = element.x + input.x;
      const portY = element.y + input.y;
      if (distance(worldX, worldY, portX, portY) < 10) {
        isDrawingWire = true;
        wireStart = { elementId: element.id, portId: input.id, x: portX, y: portY, isInput: true };
        document.getElementById('status-bar').textContent = '正在绘制导线...';
        return;
      }
    }
    for (const output of element.outputs) {
      const portX = element.x + output.x;
      const portY = element.y + output.y;
      if (distance(worldX, worldY, portX, portY) < 10) {
        isDrawingWire = true;
        wireStart = { elementId: element.id, portId: output.id, x: portX, y: portY, isInput: false };
        document.getElementById('status-bar').textContent = '正在绘制导线...';
        return;
      }
    }
  }

  // 检查是否点击了元件
  for (const element of elements) {
    if (
      worldX >= element.x &&
      worldX <= element.x + element.width &&
      worldY >= element.y &&
      worldY <= element.y + element.height
    ) {
      console.log('点击元件: button=', e.button, 'type=', e.type);

      // 中键点击复制元素（鼠标辅助点击事件，中键按钮）
      if (e.type === 'auxclick' && e.button === 1) {
        e.preventDefault(); // 阻止默认的中键行为
        e.stopPropagation(); // 阻止事件冒泡
        console.log('中键点击元素:', element.type);
        duplicateElement(element);
        return;
      }

      // 字节输入器：▲/▼ 按钮点击调节数值
      if (element.type === 'BYTE_INPUT' && e.button === 0) {
        const inCx = element.x + element.width / 2;
        let changed = false;
        // ▲ 增加按钮区域（y+18 到 y+32）
        if (worldY >= element.y + 12 && worldY <= element.y + 38 &&
            worldX >= inCx - 14 && worldX <= inCx + 14) {
          element.byteValue = ((element.byteValue || 0) + 1) % 256;
          changed = true;
        }
        // ▼ 减少按钮区域（y+94 到 y+108）
        if (worldY >= element.y + 88 && worldY <= element.y + 114 &&
            worldX >= inCx - 14 && worldX <= inCx + 14) {
          element.byteValue = ((element.byteValue || 0) - 1 + 256) % 256;
          changed = true;
        }
        if (changed) {
          saveState();
          elements = calculateCircuit(elements, wires);
          document.getElementById('status-bar').textContent = `字节输入值: ${element.byteValue}`;
          render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);
          return;
        }
      }

      if (currentTool === 'input-toggle' && element.type === 'INPUT') {
        const beforeSnapshot = takeCircuitStateSnapshot();
        element.state = !element.state;
        saveState();

        elements = calculateCircuit(elements, wires);
        const targetSnapshot = takeCircuitStateSnapshot();

        if (wireAnimationEnabled) {
          applyCircuitStateSnapshot(beforeSnapshot);
          element.state = targetSnapshot.elementStates.get(element.id) || false;

          signalAnimation = buildSignalAnimation(element.id, beforeSnapshot, targetSnapshot);
          isSignalAnimating = true;
        } else {
          signalAnimation = null;
          isSignalAnimating = false;
        }

        document.getElementById('status-bar').textContent = `输入状态已切换为: ${element.state ? '1' : '0'}`;
        render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
        return;
      } else if (currentTool === 'delete') {
        // 删除工具：删除元件
        // 删除连接到该元件的所有导线
        wires = wires.filter((wire) => wire.start.elementId !== element.id && wire.end.elementId !== element.id);
        // 删除元件
        elements = elements.filter((el) => el.id !== element.id);
        selectedElement = null;
        saveState();
        elements = calculateCircuit(elements, wires);
        document.getElementById('status-bar').textContent = '元件已删除';
        render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
        return;
      } else {
        // 选择工具：选择并准备拖拽
        // 检查是否点击了已选中的多选元件之一
        if (selectedElements.length > 1 && selectedElements.includes(element)) {
          // 开始集体拖动（移动多个已选中的元件）
          isGroupDragging = true;
          groupDragStart = { x: worldX, y: worldY };
          groupDragOffsets = selectedElements.map((el) => ({
            element: el,
            offsetX: worldX - el.x,
            offsetY: worldY - el.y,
          }));
          document.getElementById('status-bar').textContent = `集体拖动 ${selectedElements.length} 个元件`;
        } else {
          // 单选模式
          selectedElement = element;
          selectedWire = null;
          selectedElements = []; // 清除多选状态
          dragOffset.x = worldX - element.x;
          dragOffset.y = worldY - element.y;
          isDragging = true;
          lastClickedElement = element; // 记录点击的元件
          lastClickTime = Date.now(); // 记录点击时间
          dragStartPos = { x: mouseX, y: mouseY }; // 记录点击位置
          document.getElementById('status-bar').textContent = `选中元件: ${element.type}`;
        }
        render(
          ctx,
          elements,
          wires,
          selectedElement,
          selectedWire,
          null,
          selectedElements,
          [],
          null,
          false,
          zoom,
          camera,
        );
        return;
      }
    }
  }

  // 检查是否点击了导线
  for (const wire of wires) {
    if (isPointOnWire(worldX, worldY, wire)) {
      if (currentTool === 'delete') {
        // 删除工具：删除导线
        wires = wires.filter((w) => w.id !== wire.id);
        selectedWire = null;
        saveState();
        elements = calculateCircuit(elements, wires);
        document.getElementById('status-bar').textContent = '导线已删除';
        render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
        return;
      } else {
        // 选择工具：选择导线
        selectedWire = wire;
        selectedElement = null;
        document.getElementById('status-bar').textContent = '选中导线';
        return;
      }
    }
  }

  // 中键点击空白处且处于连续放置模式：直接放置副本
  if (e.type === 'auxclick' && e.button === 1 && isMiddleClickCopy && currentElementToPlace) {
    e.preventDefault();
    e.stopPropagation();

    currentElementToPlace.x = snapToGrid(worldX - currentElementToPlace.width / 2);
    currentElementToPlace.y = snapToGrid(worldY - currentElementToPlace.height / 2);
    moveElementWithAutoSeparation(
      currentElementToPlace,
      currentElementToPlace.x,
      currentElementToPlace.y,
    );

    // 放置副本
    elements.push(currentElementToPlace);
    saveState();

    // 创建新的副本用于下一次放置
    const sourceElement = lastMiddleClickElement;
    if (sourceElement) {
      // 使用最后中键复制元件作为源来创建新副本
      const newElement = createElementForMiddleClickCopy(sourceElement, worldX, worldY);
      if (newElement) {
        currentElementToPlace = newElement;
        currentElementToPlace.x = snapToGrid(worldX - currentElementToPlace.width / 2);
        currentElementToPlace.y = snapToGrid(worldY - currentElementToPlace.height / 2);
        moveElementWithAutoSeparation(
          currentElementToPlace,
          currentElementToPlace.x,
          currentElementToPlace.y,
        );
      }
    }

    document.getElementById('status-bar').textContent = '放置成功，继续中键放置，ESC取消';
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    return;
  }

  // 点击空白处
  console.log('点击空白处: currentTool=', currentTool, 'button=', e.button);
  if (currentTool === 'select' && e.button === 0) {
    if (e.ctrlKey || e.metaKey) {
      // Ctrl+左键进入框选模式
      isSelecting = true;
      isPanning = false;
      selectionStart = { x: worldX, y: worldY };
      selectionEnd = { x: worldX, y: worldY };
      // 清除之前的单选状态
      selectedElement = null;
      selectedWire = null;
      selectedElements = [];
      document.getElementById('status-bar').textContent = '框选模式：拖动鼠标选择多个元件';
    } else {
      // 左键空白处——清除选中状态
      selectedElement = null;
      selectedWire = null;
      selectedElements = [];
      // 左键 - 拖动视角
      isPanning = true;
      isSelecting = false;
      panOffset = { x: mouseX, y: mouseY };
      document.getElementById('status-bar').textContent = '正在拖动屏幕...';
    }
  } else {
    // 重置所有状态
    selectedElement = null;
    selectedWire = null;
    selectedElements = [];
    isPanning = false;
    isSelecting = false;
    document.getElementById('status-bar').textContent = '就绪';
  }
}

/**
 * 处理鼠标移动事件
 * @param {MouseEvent} e - 鼠标事件
 */
function handleMouseMove(e) {
  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;
  mousePos = { x: mouseX, y: mouseY };

  // 计算鼠标在世界坐标系中的位置
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  // 如果正在放置模块元件
  if (isPlacingFunction && currentFunctionToPlace) {
    moveElementWithAutoSeparation(
      currentFunctionToPlace,
      worldX - currentFunctionToPlace.width / 2,
      worldY - currentFunctionToPlace.height / 2,
    );
    // 先渲染背景
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    // 绘制临时模块元件
    drawTemporaryElement(ctx, currentFunctionToPlace);
    return;
  }

  // 如果正在放置普通元件
  if (isPlacingElement && currentElementToPlace) {
    moveElementWithAutoSeparation(
      currentElementToPlace,
      worldX - currentElementToPlace.width / 2,
      worldY - currentElementToPlace.height / 2,
    );
    // 先渲染背景
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    // 绘制临时元件
    drawTemporaryElement(ctx, currentElementToPlace);
    return;
  }

  // 处理拖动屏幕（平移）
  if (isPanning) {
    // 计算偏移量（转换为世界坐标）
    const deltaX = (mouseX - panOffset.x) / zoom;
    const deltaY = (mouseY - panOffset.y) / zoom;

    // 更新相机位置
    camera.x -= deltaX;
    camera.y -= deltaY;

    // 让网格背景与相机同步，确保网格线对齐世界坐标
    syncGridToCamera();

    // 更新偏移量
    panOffset = { x: mouseX, y: mouseY };

    // 重新渲染并返回
    render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);

    // 如果正在放置元件，也要绘制预览
    if (isPlacingElement && currentElementToPlace) {
      drawTemporaryElement(ctx, currentElementToPlace);
    }

    return;
  }

  // 更新框选区域
  if (isSelecting) {
    selectionEnd = { x: worldX, y: worldY };
    updateSelection();
    render(
      ctx,
      elements,
      wires,
      selectedElement,
      selectedWire,
      getSelectionRect(),
      selectedElements,
      [],
      null,
      false,
      zoom,
      camera,
    );
    return;
  }

  // 处理集体拖动
  if (isGroupDragging && selectedElements.length > 0) {
    // 将群组的新根位置对齐网格，然后将偏移量应用于每个元件
    const firstItem = groupDragOffsets[0];
    const newRootX = snapToGrid(worldX - firstItem.offsetX);
    const newRootY = snapToGrid(worldY - firstItem.offsetY);
    const deltaX = newRootX - firstItem.element.x;
    const deltaY = newRootY - firstItem.element.y;
    for (const item of groupDragOffsets) {
      const el = item.element;
      el.x += deltaX;
      el.y += deltaY;
      updateWiresForElementPosition(el);
    }
    render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);
    return;
  }

  // 更新粘贴预览位置
  if (isPasting) {
    pasteOffset = { x: worldX, y: worldY };
    render(
      ctx,
      elements,
      wires,
      selectedElement,
      selectedWire,
      null,
      selectedElements,
      clipboardElements,
      pasteOffset,
      isPasting,
      zoom,
      camera,
    );
    return;
  }

  if (isDragging && selectedElement) {
    const snappedX = snapToGrid(worldX - dragOffset.x);
    const snappedY = snapToGrid(worldY - dragOffset.y);
    // 仅在位置实际改变时移动（避免对齐时抖动）
    if (snappedX !== selectedElement.x || snappedY !== selectedElement.y) {
      moveElementWithAutoSeparation(
        selectedElement,
        snappedX,
        snappedY,
        new Set([selectedElement.id]),
      );
    }
    updateWiresForElementPosition(selectedElement);
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
  }

  if (isDrawingWire) {
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);

    // 端口吸附
    let endX = worldX;
    let endY = worldY;
    const snapDistance = 15 / zoom; // 吸附距离（转换为世界坐标）

    // 查找最近的端口
    for (const element of elements) {
      if (element.id === wireStart.elementId) continue;

      for (const input of element.inputs) {
        const portX = element.x + input.x;
        const portY = element.y + input.y;
        if (distance(worldX, worldY, portX, portY) < snapDistance) {
          endX = portX;
          endY = portY;
          break;
        }
      }
      if (endX !== worldX || endY !== worldY) break;

      for (const output of element.outputs) {
        const portX = element.x + output.x;
        const portY = element.y + output.y;
        if (distance(worldX, worldY, portX, portY) < snapDistance) {
          endX = portX;
          endY = portY;
          break;
        }
      }
      if (endX !== worldX || endY !== worldY) break;
    }

    // 应用相机变换进行绘制
    ctx.save();
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.scale(zoom, zoom);
    ctx.translate(-camera.x, -camera.y);

    // 绘制临时导线
    ctx.beginPath();
    ctx.moveTo(wireStart.x, wireStart.y);
    ctx.lineTo(endX, endY);
    ctx.strokeStyle = '#00ffff';
    ctx.lineWidth = 2 / zoom;
    ctx.stroke();

    // 绘制吸附指示
    if (endX !== worldX || endY !== worldY) {
      ctx.fillStyle = '#00ffff';
      ctx.beginPath();
      ctx.arc(endX, endY, 5 / zoom, 0, Math.PI * 2);
      ctx.fill();
    }

    // 恢复上下文
    ctx.restore();
  }

  if (isPlacingElement && currentElementToPlace) {
    // 更新当前要放置的元素位置
    currentElementToPlace.x = worldX - currentElementToPlace.width / 2;
    currentElementToPlace.y = worldY - currentElementToPlace.height / 2;
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
    // 绘制临时元素
    drawTemporaryElement(ctx, currentElementToPlace);
  }
}

/**
 * 绘制临时元素
 * @param {CanvasRenderingContext2D} ctx - 画布上下文
 * @param {object} element - 要绘制的临时元素
 */
function drawTemporaryElement(ctx, element) {
  // 绘制临时元件，使用与渲染模块相同的相机变换
  ctx.save();
  ctx.translate(ctx.canvas.width / 2, ctx.canvas.height / 2);
  ctx.scale(zoom, zoom);
  ctx.translate(-camera.x, -camera.y);

  // 绘制元件背景
  ctx.fillStyle = 'rgba(0, 255, 255, 0.2)';
  ctx.strokeStyle = 'rgba(0, 255, 255, 0.7)';
  ctx.lineWidth = 1 / zoom;
  ctx.beginPath();
  ctx.rect(element.x, element.y, element.width, element.height);
  ctx.fill();
  ctx.stroke();

  // 绘制元件符号（文字大小跟随框大小变化，与红绿色元件一致）
  ctx.fillStyle = '#00ffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  switch (element.type) {
    case 'AND':
      ctx.font = 'bold ' + Math.max(10, Math.min(22, element.height * 0.35)) + 'px sans-serif';
      ctx.fillText('AND', element.x + element.width / 2, element.y + element.height / 2);
      break;
    case 'OR':
      ctx.font = 'bold ' + Math.max(10, Math.min(22, element.height * 0.35)) + 'px sans-serif';
      ctx.fillText('OR', element.x + element.width / 2, element.y + element.height / 2);
      break;
    case 'NOT':
      ctx.font = 'bold ' + Math.max(10, Math.min(22, element.height * 0.35)) + 'px sans-serif';
      ctx.fillText('NOT', element.x + element.width / 2, element.y + element.height / 2);
      break;
    case 'INPUT':
      ctx.font = 'bold ' + Math.max(10, Math.min(22, element.height * 0.35)) + 'px sans-serif';
      ctx.fillText('IN', element.x + element.width / 2, element.y + element.height / 2);
      break;
    case 'OUTPUT':
      ctx.font = 'bold ' + Math.max(10, Math.min(22, element.height * 0.35)) + 'px sans-serif';
      ctx.fillText('OUT', element.x + element.width / 2, element.y + element.height / 2);
      break;
    case 'FUNCTION':
      // 绘制模块块边框
      ctx.strokeStyle = '#00ffff';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.strokeRect(element.x, element.y, element.width, element.height);
      ctx.setLineDash([]);
      // 绘制模块名称（文字大小跟随框大小变化，与红绿色元件一致）
      ctx.fillStyle = '#00ffff';
      ctx.font = Math.max(8, Math.min(14, element.height * 0.25)) + 'px Arial';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(element.name || 'Func', element.x + element.width / 2, element.y + element.height / 2);
      break;
  }

  // 绘制端口
  for (const input of element.inputs) {
    const portX = element.x + input.x;
    const portY = element.y + input.y;
    ctx.fillStyle = '#00ffff';
    ctx.beginPath();
    ctx.arc(portX, portY, 5 / zoom, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const output of element.outputs) {
    const portX = element.x + output.x;
    const portY = element.y + output.y;
    ctx.fillStyle = '#00ffff';
    ctx.beginPath();
    ctx.arc(portX, portY, 5 / zoom, 0, Math.PI * 2);
    ctx.fill();
  }

  // 恢复上下文
  ctx.restore();
}

/**
 * 获取框选矩形
 * @returns {object|null} 框选矩形或null
 */
function getSelectionRect() {
  if (!isSelecting) return null;
  return {
    x: Math.min(selectionStart.x, selectionEnd.x),
    y: Math.min(selectionStart.y, selectionEnd.y),
    width: Math.abs(selectionEnd.x - selectionStart.x),
    height: Math.abs(selectionEnd.y - selectionStart.y),
  };
}

/**
 * 更新选中的元件列表
 */
function updateSelection() {
  const rect = getSelectionRect();
  if (!rect || rect.width < 5 || rect.height < 5) return; // 太小的框选忽略

  selectedElements = [];
  for (const element of elements) {
    // 检查元件是否在框选区域内
    const elementCenterX = element.x + element.width / 2;
    const elementCenterY = element.y + element.height / 2;

    if (
      elementCenterX >= rect.x &&
      elementCenterX <= rect.x + rect.width &&
      elementCenterY >= rect.y &&
      elementCenterY <= rect.y + rect.height
    ) {
      selectedElements.push(element);
    }
  }
}

/**
 * 删除选中的元件和导线
 */
function deleteSelected() {
  if (selectedElements.length === 0) return;

  const elementIds = selectedElements.map((el) => el.id);

  // 删除连接到选中元件的所有导线
  wires = wires.filter(
    (wire) => !elementIds.includes(wire.start.elementId) && !elementIds.includes(wire.end.elementId),
  );

  // 删除选中的元件
  elements = elements.filter((el) => !elementIds.includes(el.id));

  // 清除选中状态
  selectedElements = [];
  selectedElement = null;
  selectedWire = null;

  saveState();
  elements = calculateCircuit(elements, wires);
  document.getElementById('status-bar').textContent = `已删除 ${elementIds.length} 个元件`;
  render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);
}

/**
 * 复制选中的元件到剪贴板
 */
function copySelected() {
  if (selectedElements.length === 0) {
    document.getElementById('status-bar').textContent = '没有选中的元件可复制';
    return;
  }

  // 深拷贝选中的元件
  clipboardElements = selectedElements.map((el) => {
    const newEl = {
      ...el,
      _originalId: el.id, // 保存原始标识符用于导线映射
      id: generateId(), // 生成新标识符
      inputs: el.inputs.map((input) => ({ ...input })),
      outputs: el.outputs.map((output) => ({ ...output })),
    };

    // 如果是模块元件，需要深拷贝模块数据
    if (el.type === 'FUNCTION' && el.moduleData) {
      newEl.moduleData = JSON.parse(JSON.stringify(el.moduleData));
    }

    return newEl;
  });

  // 复制选中元件之间的导线
  const selectedIds = selectedElements.map((el) => el.id);
  clipboardWires = wires
    .filter((wire) => selectedIds.includes(wire.start.elementId) && selectedIds.includes(wire.end.elementId))
    .map((wire) => ({
      ...wire,
      id: generateId(),
      start: { ...wire.start },
      end: { ...wire.end },
    }));

  // 计算选中元件的中心点
  const centerX = selectedElements.reduce((sum, el) => sum + el.x + el.width / 2, 0) / selectedElements.length;
  const centerY = selectedElements.reduce((sum, el) => sum + el.y + el.height / 2, 0) / selectedElements.length;

  // 保存相对偏移量
  clipboardElements.forEach((el) => {
    el._copyOffsetX = el.x - centerX;
    el._copyOffsetY = el.y - centerY;
  });

  document.getElementById('status-bar').textContent =
    `已复制 ${clipboardElements.length} 个元件和 ${clipboardWires.length} 条导线，按 Ctrl+V 粘贴`;
}

/**
 * 开始粘贴模式
 */
function startPaste() {
  if (clipboardElements.length === 0) {
    document.getElementById('status-bar').textContent = '剪贴板为空，先复制一些元件';
    return;
  }

  // 计算鼠标在世界坐标系中的位置
  const rect = canvas.getBoundingClientRect();
  const mouseX = mousePos.x;
  const mouseY = mousePos.y;
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  isPasting = true;
  pasteOffset = { x: worldX, y: worldY };
  console.log('startPaste: isPasting =', isPasting, 'pasteOffset =', pasteOffset);
  document.getElementById('status-bar').textContent = '粘贴模式：点击鼠标左键放置，按 Esc 取消';
  render(
    ctx,
    elements,
    wires,
    selectedElement,
    selectedWire,
    null,
    selectedElements,
    clipboardElements,
    pasteOffset,
    isPasting,
    zoom,
    camera,
  );
}

/**
 * 执行粘贴
 */
function executePaste() {
  if (!isPasting || clipboardElements.length === 0) return;

  const newElements = [];
  const idMapping = {}; // 旧标识符到新标识符的映射

  // 创建新元件
  for (const template of clipboardElements) {
    let newElement;
    if (template.type === 'FUNCTION' && template.moduleData) {
      // 模块元件需要特殊处理，传递模块数据
      newElement = createElement('FUNCTION', 0, 0, {
        name: template.name,
        functionElements: template.moduleData.elements,
        functionWires: template.moduleData.wires,
        inputElements: template.moduleData.inputElementIds,
        outputElements: template.moduleData.outputElementIds,
      });
    } else {
      newElement = createElement(template.type, 0, 0);
    }

    if (newElement) {
      moveElementWithAutoSeparation(
        newElement,
        pasteOffset.x + template._copyOffsetX,
        pasteOffset.y + template._copyOffsetY,
      );
      newElement.state = template.state;

      // 使用与模板相同的大小，不进行缩放
      newElement.width = template.width;
      newElement.height = template.height;

      // 使用与模板相同的端口位置
      for (let i = 0; i < newElement.inputs.length; i++) {
        if (template.inputs[i]) {
          newElement.inputs[i].x = template.inputs[i].x;
          newElement.inputs[i].y = template.inputs[i].y;
        }
      }
      for (let i = 0; i < newElement.outputs.length; i++) {
        if (template.outputs[i]) {
          newElement.outputs[i].x = template.outputs[i].x;
          newElement.outputs[i].y = template.outputs[i].y;
        }
      }

      // 保存标识符映射（用于后续连接导线）
      idMapping[template._originalId] = newElement.id;

      elements.push(newElement);
      newElements.push(newElement);
    }
  }

  // 创建导线连接
  for (const wireTemplate of clipboardWires) {
    const newStartElementId = idMapping[wireTemplate.start.elementId];
    const newEndElementId = idMapping[wireTemplate.end.elementId];

    if (newStartElementId && newEndElementId) {
      // 找到对应的元件
      const startElement = newElements.find((el) => el.id === newStartElementId);
      const endElement = newElements.find((el) => el.id === newEndElementId);

      if (startElement && endElement) {
        // 通过索引找到对应的端口（创建元件函数创建的端口标识符不同，但索引相同）
        const startElementTemplate = clipboardElements.find((el) => el._originalId === wireTemplate.start.elementId);
        const endElementTemplate = clipboardElements.find((el) => el._originalId === wireTemplate.end.elementId);

        if (startElementTemplate && endElementTemplate) {
          // 找到端口索引
          const startPortIndex = wireTemplate.start.isInput
            ? startElementTemplate.inputs.findIndex((p) => p.id === wireTemplate.start.portId)
            : startElementTemplate.outputs.findIndex((p) => p.id === wireTemplate.start.portId);
          const endPortIndex = wireTemplate.end.isInput
            ? endElementTemplate.inputs.findIndex((p) => p.id === wireTemplate.end.portId)
            : endElementTemplate.outputs.findIndex((p) => p.id === wireTemplate.end.portId);

          // 通过索引获取新元件的端口
          const startPort = wireTemplate.start.isInput
            ? startElement.inputs[startPortIndex]
            : startElement.outputs[startPortIndex];
          const endPort = wireTemplate.end.isInput ? endElement.inputs[endPortIndex] : endElement.outputs[endPortIndex];

          if (startPort && endPort) {
            const newWire = {
              id: generateId(),
              start: {
                elementId: newStartElementId,
                portId: startPort.id,
                x: startElement.x + startPort.x,
                y: startElement.y + startPort.y,
                isInput: wireTemplate.start.isInput,
              },
              end: {
                elementId: newEndElementId,
                portId: endPort.id,
                x: endElement.x + endPort.x,
                y: endElement.y + endPort.y,
                isInput: wireTemplate.end.isInput,
              },
              state: wireTemplate.state,
            };
            wires.push(newWire);
          }
        }
      }
    }
  }

  // 清除选中状态，选中新粘贴的元件
  selectedElements = newElements;
  selectedElement = null;
  selectedWire = null;

  isPasting = false;
  saveState();
  elements = calculateCircuit(elements, wires);
  document.getElementById('status-bar').textContent =
    `已粘贴 ${newElements.length} 个元件和 ${clipboardWires.length} 条导线`;
  render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);
}

/**
 * 取消粘贴模式
 */
function cancelPaste() {
  if (isPasting) {
    isPasting = false;
    document.getElementById('status-bar').textContent = '已取消粘贴';
    render(
      ctx,
      elements,
      wires,
      selectedElement,
      selectedWire,
      null,
      selectedElements,
      clipboardElements,
      pasteOffset,
      isPasting,
      zoom,
      camera,
    );
  }
}

/**
 * 恢复模块面板的点击事件
 */
function restoreModulePanelEvents() {
  const modulePanel = document.getElementById('module-panel');
  const moduleList = document.getElementById('module-list');
  const moduleItems = document.querySelectorAll('.module-item');
  modulePanel.style.pointerEvents = 'none';
  moduleList.style.pointerEvents = 'auto';
  moduleItems.forEach((item) => (item.style.pointerEvents = 'auto'));
}

/**
 * 处理鼠标释放事件
 * @param {MouseEvent} e - 鼠标事件
 */
function handleMouseUp(e) {
  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  // 计算鼠标在世界坐标系中的位置
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  console.log('鼠标释放: button=', e.button, 'isPanning=', isPanning);

  // 处理右键释放 - 结束拖动屏幕
  if (e.button === 2) {
    console.log('检测到右键释放, isPanning=', isPanning);
    if (isPanning) {
      isPanning = false;
      saveState();
      document.getElementById('status-bar').textContent = '屏幕拖动完成';
      render(
        ctx,
        elements,
        wires,
        selectedElement,
        selectedWire,
        null,
        selectedElements,
        [],
        null,
        false,
        zoom,
        camera,
      );
    }
    return;
  }

  // 处理左键释放 - 处理视角拖动结束、框选结束、单选拖动结束、集体拖动结束
  if (e.button === 0) {
    // 处理左键拖动视角结束
    if (isPanning) {
      isPanning = false;
      document.getElementById('status-bar').textContent = '就绪';
      render(
        ctx,
        elements,
        wires,
        selectedElement,
        selectedWire,
        null,
        selectedElements,
        [],
        null,
        false,
        zoom,
        camera,
      );
    }

    // 处理框选结束
    if (isSelecting) {
      isSelecting = false;
      const rect = getSelectionRect();
      if (rect && rect.width >= 5 && rect.height >= 5) {
        updateSelection();
        if (selectedElements.length > 0) {
          document.getElementById('status-bar').textContent =
            `已选中 ${selectedElements.length} 个元件，按 Ctrl+D 删除，Ctrl+C 复制`;
        } else {
          document.getElementById('status-bar').textContent = '就绪';
        }
      }
      render(
        ctx,
        elements,
        wires,
        selectedElement,
        selectedWire,
        null,
        selectedElements,
        [],
        null,
        false,
        zoom,
        camera,
      );
    }

    // 处理单选拖动结束
    if (isDragging) {
      moveElementWithAutoSeparation(
        selectedElement,
        selectedElement.x,
        selectedElement.y,
        new Set([selectedElement.id]),
      );
      updateWiresForElementPosition(selectedElement);
      saveState();
      document.getElementById('status-bar').textContent = '元素移动完成';

      // 检查是否是点击（而非拖动）
      const moveDistance = dragStartPos
        ? Math.sqrt(Math.pow(mouseX - dragStartPos.x, 2) + Math.pow(mouseY - dragStartPos.y, 2))
        : 0;
      if (moveDistance < 5 && lastClickedElement === selectedElement && Date.now() - lastClickTime < 300) {
        // 这是点击，显示注释输入框
        showCommentModal(selectedElement);
        lastClickedElement = null;
        dragStartPos = null;
      }

      isDragging = false;
    }

    // 处理集体拖动结束
    if (isGroupDragging) {
      isGroupDragging = false;
      resolveGroupOverlapAfterMove(selectedElements);
      saveState();
      document.getElementById('status-bar').textContent = `集体移动完成，共 ${selectedElements.length} 个元件`;
    }

    // 处理放置元素
    if (isPlacingElement && currentElementToPlace) {
      // 检查点击的是否是工具栏按钮，如果是则不放置
      const target = e.target || e.srcElement;
      if (target && target.closest && target.closest('.toolbar')) {
        // 点击的是工具栏按钮，不执行放置，让工具栏按钮的处理模块来处理
      } else {
        moveElementWithAutoSeparation(currentElementToPlace, currentElementToPlace.x, currentElementToPlace.y);
        elements.push(currentElementToPlace);
        saveState();

        if (isMiddleClickCopy) {
          // 中键复制连续放置模式：保持状态，用户可以继续放置
          document.getElementById('status-bar').textContent = '放置成功，继续中键放置，ESC取消';
          render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
        } else {
          // 普通工具栏放置模式：放置后退出放置状态
          isPlacingElement = false;
          currentElementToPlace = null;
          document.getElementById('status-bar').textContent = '元件放置成功';

          // 切换回选择工具状态
          currentTool = 'select';
          clearToolbarActive();
          document.getElementById('btn-select').classList.add('active');

          render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
        }
      }
      return;
    }

    // 处理绘制导线
    if (isDrawingWire) {
      // 检查是否点击了目标端口
      for (const element of elements) {
        if (element.id === wireStart.elementId) continue;

        for (const input of element.inputs) {
          const portX = element.x + input.x;
          const portY = element.y + input.y;
          if (distance(worldX, worldY, portX, portY) < 10 / zoom) {
            // 确保不会将输入端口连接到输入端口
            if (!wireStart.isInput) {
              const startElement = elements.find((e) => e.id === wireStart.elementId);
              const startPortIndex = startElement
                ? startElement.outputs.findIndex((p) => p.id === wireStart.portId)
                : -1;
              const wire = {
                id: generateId(),
                start: { ...wireStart, portIndex: startPortIndex },
                end: { elementId: element.id, portId: input.id, x: portX, y: portY, isInput: true, portIndex: -1 },
              };
              wires.push(wire);
              saveState();
              elements = calculateCircuit(elements, wires);
            }
            isDrawingWire = false;
            wireStart = null;
            document.getElementById('status-bar').textContent = '导线连接成功';
            render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
            return;
          }
        }

        for (const output of element.outputs) {
          const portX = element.x + output.x;
          const portY = element.y + output.y;
          if (distance(worldX, worldY, portX, portY) < 10 / zoom) {
            // 确保不会将输出端口连接到输出端口
            if (wireStart.isInput) {
              const endElement = elements.find((e) => e.id === element.id);
              const endPortIndex = endElement ? endElement.outputs.findIndex((p) => p.id === output.id) : -1;
              const wire = {
                id: generateId(),
                start: { ...wireStart, portIndex: -1 },
                end: {
                  elementId: element.id,
                  portId: output.id,
                  x: portX,
                  y: portY,
                  isInput: false,
                  portIndex: endPortIndex,
                },
              };
              wires.push(wire);
              saveState();
              elements = calculateCircuit(elements, wires);
            }
            isDrawingWire = false;
            wireStart = null;
            document.getElementById('status-bar').textContent = '导线连接成功';
            render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
            return;
          }
        }
      }

      // 取消绘制导线
      isDrawingWire = false;
      wireStart = null;
      document.getElementById('status-bar').textContent = '取消绘制导线';
      render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
      return;
    }

    return;
  }
}

/**
 * 切换网格显示
 */
function toggleGrid() {
  gridEnabled = !gridEnabled;
  const grid = document.getElementById('grid');
  grid.style.display = gridEnabled ? 'block' : 'none';
  document.getElementById('status-bar').textContent = gridEnabled ? '网格已启用' : '网格已禁用';
}

/**
 * 撤销操作
 */
function undo() {
  if (historyIndex > 0) {
    historyIndex--;
    const state = history[historyIndex];
    elements = JSON.parse(state.elements);
    wires = JSON.parse(state.wires);
    selectedElement = null;
    selectedWire = null;
    document.getElementById('status-bar').textContent = '已撤销';
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
  }
}

/**
 * 重做操作
 */
function redo() {
  if (historyIndex < history.length - 1) {
    historyIndex++;
    const state = history[historyIndex];
    elements = JSON.parse(state.elements);
    wires = JSON.parse(state.wires);
    selectedElement = null;
    selectedWire = null;
    document.getElementById('status-bar').textContent = '已重做';

    // 清除当前索引之后的历史记录（分支历史）
    history = history.slice(0, historyIndex + 1);

    // 保存到本地存储和服务器
    saveToLocalStorage();
    saveToServer();

    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
  }
}

/**
 * 保存状态到历史记录
 */
function saveState() {
  // 移除当前索引之后的历史记录
  history = history.slice(0, historyIndex + 1);
  // 添加新状态
  history.push({
    elements: JSON.stringify(elements),
    wires: JSON.stringify(wires),
  });
  // 限制历史记录长度，防止内存增长
  const MAX_HISTORY = 100;
  if (history.length > MAX_HISTORY) {
    const excess = history.length - MAX_HISTORY;
    history.splice(0, excess);
    historyIndex -= excess;
  }
  historyIndex++;

  // 保存到本地存储
  saveToLocalStorage();

  // 保存到服务器
  saveToServer();
}

/**
 * 清空电路
 */
function clearCircuit() {
  // 清空元件和导线
  elements = [];
  wires = [];
  selectedElement = null;
  selectedWire = null;

  // 重置网格背景位置
  syncGridToCamera();

  // 保存状态
  saveState();

  // 更新状态提示
  document.getElementById('status-bar').textContent = '电路已清空';

  // 重新渲染
  render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);
}

function updateWirePositions(wire) {
  if (!wire.start || !wire.end) return;

  const startElement = elements.find((e) => e.id === wire.start.elementId);
  const endElement = elements.find((e) => e.id === wire.end.elementId);

  if (!startElement || !endElement) return;

  if (wire.start.portId) {
    const startPort = [...(startElement.outputs || []), ...(startElement.inputs || [])].find(
      (p) => p.id === wire.start.portId,
    );
    if (startPort) {
      wire.start.x = startElement.x + startPort.x;
      wire.start.y = startElement.y + startPort.y;
    }
  }

  if (wire.end.portId) {
    const endPort = [...(endElement.outputs || []), ...(endElement.inputs || [])].find((p) => p.id === wire.end.portId);
    if (endPort) {
      wire.end.x = endElement.x + endPort.x;
      wire.end.y = endElement.y + endPort.y;
    }
  }
}

/**
 * 保存到本地存储
 */
function saveToLocalStorage() {
  try {
    localStorage.setItem('circuitElements', JSON.stringify(elements));
    localStorage.setItem('circuitWires', JSON.stringify(wires));

    // 保存网格大小
    let gridSize = 20;
    const grid = document.getElementById('grid');
    if (grid) {
      const currentBgSize = getComputedStyle(grid).backgroundSize;
      const sizeMatch = currentBgSize.match(/(\d+)px\s+(\d+)px/);
      if (sizeMatch) {
        gridSize = parseInt(sizeMatch[1]);
      }
    }
    localStorage.setItem('circuitGridSize', gridSize);

    // 保存网格位置（屏幕位置）
    let gridPosition = { x: 0, y: 0 };
    if (grid) {
      const currentBgPos = grid.style.backgroundPosition || '0px 0px';
      const posMatch = currentBgPos.match(/(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/);
      if (posMatch) {
        gridPosition = {
          x: parseFloat(posMatch[1]),
          y: parseFloat(posMatch[2]),
        };
      }
    }
    localStorage.setItem('circuitGridPosition', JSON.stringify(gridPosition));
  } catch (error) {
    console.error('保存到本地存储失败:', error);
  }
}

/**
 * 保存到服务器
 */
async function saveToServer() {
  lastSaveTime = Date.now(); // 更新保存时间戳
  try {
    // 获取网格大小
    let gridSize = 20;
    const grid = document.getElementById('grid');
    if (grid) {
      const currentBgSize = getComputedStyle(grid).backgroundSize;
      const sizeMatch = currentBgSize.match(/(\d+)px\s+(\d+)px/);
      if (sizeMatch) {
        gridSize = parseInt(sizeMatch[1]);
      }
    }

    // 获取网格背景位置（屏幕位置）
    let gridPosition = { x: 0, y: 0 };
    if (grid) {
      const currentBgPos = grid.style.backgroundPosition || '0px 0px';
      const posMatch = currentBgPos.match(/(-?\d+(?:\.\d+)?)px\s+(-?\d+(?:\.\d+)?)px/);
      if (posMatch) {
        gridPosition = {
          x: parseFloat(posMatch[1]),
          y: parseFloat(posMatch[2]),
        };
      }
    }

    const response = await fetch('/api/save-circuit', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        elements: elements,
        wires: wires,
        gridSize: gridSize,
        gridPosition: gridPosition,
      }),
    });
    const result = await response.json();
    console.log('保存到服务器:', result);
  } catch (error) {
    console.error('保存到服务器失败:', error);
  }
}

/**
 * 从服务器加载
 */
export async function loadFromServer() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const response = await fetch('/api/load-circuit', {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const result = await response.json();

    // 保存当前选中的元件标识符
    const selectedElementIds = selectedElements.map((el) => el.id);

    if (result.elements) {
      elements = result.elements;
    }
    if (result.wires) {
      wires = result.wires;
    }

    // 加载网格大小
    if (result.gridSize) {
      const grid = document.getElementById('grid');
      if (grid) {
        grid.style.backgroundSize = `${result.gridSize}px ${result.gridSize}px`;
      }
    }

    // 加载网格位置（屏幕位置）
    if (result.gridPosition) {
      const grid = document.getElementById('grid');
      if (grid) {
        grid.style.backgroundPosition = `${result.gridPosition.x}px ${result.gridPosition.y}px`;
      }
    }

    // 重新计算电路状态，确保导线颜色正确
    elements = calculateCircuit(elements, wires);

    // 恢复选中状态
    if (selectedElementIds.length > 0) {
      selectedElements = elements.filter((el) => selectedElementIds.includes(el.id));
    }

    // 渲染更新
    render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);

    console.log('从服务器加载:', result);
  } catch (error) {
    console.error('从服务器加载失败:', error);
  }
}

/**
 * 从本地存储加载
 */
function loadFromLocalStorage() {
  try {
    const savedElements = localStorage.getItem('circuitElements');
    const savedWires = localStorage.getItem('circuitWires');

    if (savedElements) {
      elements = JSON.parse(savedElements);
    }
    if (savedWires) {
      wires = JSON.parse(savedWires);
    }

    // 加载网格大小
    const savedGridSize = localStorage.getItem('circuitGridSize');
    if (savedGridSize) {
      const grid = document.getElementById('grid');
      if (grid) {
        grid.style.backgroundSize = `${parseInt(savedGridSize)}px ${parseInt(savedGridSize)}px`;
      }
    }

    // 加载网格位置（屏幕位置）
    const savedGridPosition = localStorage.getItem('circuitGridPosition');
    if (savedGridPosition) {
      const grid = document.getElementById('grid');
      if (grid) {
        const gridPosition = JSON.parse(savedGridPosition);
        grid.style.backgroundPosition = `${gridPosition.x}px ${gridPosition.y}px`;
      }
    }

    // 重新计算电路状态，确保导线颜色正确
    elements = calculateCircuit(elements, wires);
  } catch (error) {
    console.error('从本地存储加载失败:', error);
  }
}

/**
 * 处理鼠标滚轮事件，实现缩放功能
 * @param {WheelEvent} e - 鼠标滚轮事件
 */
function handleWheel(e) {
  e.preventDefault();

  const rect = canvas.getBoundingClientRect();
  const mouseX = e.clientX - rect.left;
  const mouseY = e.clientY - rect.top;

  // 计算缩放因子
  const scaleFactor = e.deltaY > 0 ? 0.9 : 1.1;
  const newZoom = zoom * scaleFactor;

  // 限制缩放范围
  if (newZoom < 0.1 || newZoom > 10) return;

  // 保存当前状态
  saveState();

  // 计算鼠标在世界坐标系中的位置
  const worldX = (mouseX - canvas.width / 2) / zoom + camera.x;
  const worldY = (mouseY - canvas.height / 2) / zoom + camera.y;

  // 更新缩放级别
  zoom = newZoom;

  // 调整相机位置，使鼠标指向的点在缩放后保持不变
  camera.x = worldX - (mouseX - canvas.width / 2) / zoom;
  camera.y = worldY - (mouseY - canvas.height / 2) / zoom;

  // 调整网格大小和位置
  const grid = document.getElementById('grid');
  if (grid) {
    // 计算新的网格大小
    const newGridSize = Math.max(5, Math.min(100, 20 * zoom));

    // 更新网格大小
    grid.style.backgroundSize = `${newGridSize}px ${newGridSize}px`;

    // 更新网格位置，使其与相机同步
    const gridX = (-camera.x * zoom) % newGridSize;
    const gridY = (-camera.y * zoom) % newGridSize;
    grid.style.backgroundPosition = `${gridX}px ${gridY}px`;
  }

  // 重新渲染
  render(ctx, elements, wires, selectedElement, selectedWire, null, [], [], null, false, zoom, camera);

  // 绘制临时元素
  if (isPlacingElement && currentElementToPlace) {
    drawTemporaryElement(ctx, currentElementToPlace);
  }
}

/**
 * 初始化模块面板
 */
async function initModulePanel() {
  // 从服务器加载保存的模块
  await loadModulesFromServer();

  // 绑定命名弹窗事件
  document.getElementById('confirm-save-module').addEventListener('click', async () => {
    const nameInput = document.getElementById('function-name-input');
    const name = nameInput.value.trim();
    if (!name) {
      alert('请输入模块名称');
      nameInput.focus();
      return;
    }

    const success = await saveSelectedAsFunction(name);
    if (success) {
      closeModal(document.getElementById('name-modal'));
      nameInput.value = '';
      isNameModalOpen = false;
    } else {
      // 保存失败时用弹窗提示
      const statusText = document.getElementById('status-bar').textContent;
      alert(statusText);
      nameInput.focus();
      nameInput.select();
    }
  });

  document.getElementById('cancel-save-module').addEventListener('click', () => {
    closeModal(document.getElementById('name-modal'));
    document.getElementById('function-name-input').value = '';
    isNameModalOpen = false;
  });

  document.getElementById('function-name-input').addEventListener('keypress', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      document.getElementById('confirm-save-module').click();
    }
  });
}

/**
 * 初始化注释弹窗
 */
function initCommentModal() {
  const commentModal = document.getElementById('comment-modal');
  const commentInput = document.getElementById('comment-input');
  const confirmBtn = document.getElementById('confirm-comment');
  const cancelBtn = document.getElementById('cancel-comment');

  confirmBtn.addEventListener('click', () => {
    if (commentTargetElement) {
      // 更新元件数组中的对应元件
      const elementInArray = elements.find((el) => el.id === commentTargetElement.id);
      if (elementInArray) {
        elementInArray.comment = commentInput.value;
      }
      saveState();
      render(
        ctx,
        elements,
        wires,
        selectedElement,
        selectedWire,
        null,
        selectedElements,
        [],
        null,
        false,
        zoom,
        camera,
      );
    }
    closeModal(commentModal);
    isEditingComment = false;
    commentTargetElement = null;
  });

  cancelBtn.addEventListener('click', () => {
    closeModal(commentModal);
    isEditingComment = false;
    commentTargetElement = null;
  });

  commentInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && e.ctrlKey) {
      confirmBtn.click();
    } else if (e.key === 'Escape') {
      cancelBtn.click();
    }
  });
}

/**
 * 显示注释编辑弹窗
 */
function showCommentModal(element) {
  // 重新从元件数组获取最新数据，确保注释是最新的
  const latestElement = elements.find((el) => el.id === element.id) || element;
  commentTargetElement = latestElement;
  const commentModal = document.getElementById('comment-modal');
  const commentInput = document.getElementById('comment-input');
  commentInput.value = latestElement.comment || '';
  commentModal.classList.remove('closing');
  commentModal.classList.add('show');
  isEditingComment = true;
  commentInput.focus();
}

/**
 * 初始化字节值设置弹窗
 */
function initByteValueModal() {
  const modal = document.getElementById('byte-value-modal');
  const input = document.getElementById('byte-value-input');
  const confirmBtn = document.getElementById('confirm-byte-value');
  const cancelBtn = document.getElementById('cancel-byte-value');

  confirmBtn.addEventListener('click', () => {
    if (selectedElement && selectedElement.type === 'BYTE_INPUT') {
      const el = elements.find((e) => e.id === selectedElement.id);
      if (el) {
        let val = parseInt(input.value, 10);
        if (isNaN(val)) val = 0;
        if (val < 0) val = 0;
        if (val > 255) val = 255;
        el.byteValue = val;
        saveState();
        elements = calculateCircuit(elements, wires);
        render(ctx, elements, wires, selectedElement, selectedWire, null, selectedElements, [], null, false, zoom, camera);
        document.getElementById('status-bar').textContent = `字节输入值已设为 ${val}`;
      }
    }
    closeModal(modal);
  });

  cancelBtn.addEventListener('click', () => {
    closeModal(modal);
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      confirmBtn.click();
    } else if (e.key === 'Escape') {
      cancelBtn.click();
    }
  });
}

/**
 * 显示字节值设置弹窗
 * @param {object} element - BYTE_INPUT 元件
 */
function showByteValueModal(element) {
  const el = elements.find((e) => e.id === element.id) || element;
  const modal = document.getElementById('byte-value-modal');
  const input = document.getElementById('byte-value-input');
  input.value = el.byteValue !== undefined ? el.byteValue : 0;
  modal.classList.remove('closing');
  modal.classList.add('show');
  input.focus();
  input.select();
}

/**
 * 保存选中的元件为模块
 * @returns {boolean} 是否保存成功
 */
async function saveSelectedAsFunction(name) {
  // 检查名字是否为空
  if (!name || name.trim() === '') {
    document.getElementById('status-bar').textContent = '模块名称不能为空';
    return false;
  }

  // 检查名字是否已存在
  const nameExists = savedModules.some((func) => func.name === name);
  if (nameExists) {
    document.getElementById('status-bar').textContent = `模块 "${name}" 已存在，请使用其他名称`;
    return false;
  }

  // 检查选中的元件中是否有输入和输出
  const hasInput = selectedElements.some((el) => el.type === 'INPUT');
  const hasOutput = selectedElements.some((el) => el.type === 'OUTPUT');

  if (!hasInput || !hasOutput) {
    document.getElementById('status-bar').textContent = '选中的模块需要包含至少一个输入和一个输出';
    return false;
  }

  // 获取选中元件之间的导线
  const selectedIds = selectedElements.map((el) => el.id);
  const selectedWires = wires.filter(
    (wire) => selectedIds.includes(wire.start.elementId) && selectedIds.includes(wire.end.elementId),
  );

  // 获取输入和输出元件标识符列表
  const inputElementIds = selectedElements.filter((el) => el.type === 'INPUT').map((el) => el.id);
  const outputElementIds = selectedElements.filter((el) => el.type === 'OUTPUT').map((el) => el.id);

  if (outputElementIds.length === 0) {
    document.getElementById('status-bar').textContent = '需要一个输出元件';
    return false;
  }

  // 创建模块数据
  const moduleData = {
    id: generateId(),
    name: name,
    elements: JSON.parse(JSON.stringify(selectedElements)),
    wires: JSON.parse(JSON.stringify(selectedWires)),
    inputElementIds: inputElementIds,
    outputElementIds: outputElementIds,
  };

  // 保存到本地数组
  savedModules.push(moduleData);

  // 保存到服务器
  await saveModuleToServer(moduleData);

  // 更新模块面板
  updateModulePanel();

  document.getElementById('status-bar').textContent = `模块 "${name}" 已保存`;
  return true;
}

/**
 * 更新模块面板显示
 */
function updateModulePanel() {
  const listContainer = document.getElementById('module-list');
  listContainer.innerHTML = '';

  savedModules.forEach((func, index) => {
    const item = document.createElement('div');
    item.className = 'module-item';

    // 左侧名称区域（点击放置模块）
    const nameSpan = document.createElement('span');
    nameSpan.textContent = func.name;
    nameSpan.style.cssText = 'flex: 1; cursor: pointer;';
    nameSpan.addEventListener('click', (e) => {
      e.stopPropagation();
      startPlaceFunction(func);
    });

    // 右侧删除按钮
    const deleteBtn = document.createElement('button');
    deleteBtn.textContent = '×';
    deleteBtn.className = 'function-delete-btn';
    deleteBtn.style.cssText =
      'background: rgba(255,0,0,0.2); border: 1px solid rgba(255,0,0,0.4); color: #ff6666; padding: 2px 8px; border-radius: 4px; cursor: pointer; font-size: 14px; line-height: 1;';
    deleteBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      deleteFunction(index);
    });

    item.appendChild(nameSpan);
    item.appendChild(deleteBtn);
    item.style.cssText = 'display: flex; align-items: center; justify-content: space-between;';
    listContainer.appendChild(item);
  });
}

/**
 * 删除模块
 */
async function deleteFunction(index) {
  if (index >= 0 && index < savedModules.length) {
    const modName = savedModules[index].name;
    savedModules.splice(index, 1);
    await saveModulesToServer();
    updateModulePanel();
    document.getElementById('status-bar').textContent = `模块 "${modName}" 已删除`;
  }
}

/**
 * 保存所有模块到服务器
 */
async function saveModulesToServer() {
  try {
    const response = await fetch('/api/save-modules', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ functions: savedModules }),
    });
    const result = await response.json();
    console.log('模块列表保存到服务器:', result);
  } catch (error) {
    console.error('保存模块列表到服务器失败:', error);
  }
}

/**
 * 开始放置模块元件
 */
function startPlaceFunction(modData) {
  console.log('startPlaceFunction called with:', modData.name);

  // 获取画布中心位置（作为默认放置位置）
  const canvasCenterX = canvas.width / 2;
  const canvasCenterY = canvas.height / 2;

  // 创建模块元件
  const funcElement = createElement('FUNCTION', canvasCenterX, canvasCenterY, {
    name: modData.name,
    functionElements: JSON.parse(JSON.stringify(modData.elements)),
    functionWires: JSON.parse(JSON.stringify(modData.wires)),
    inputElements: JSON.parse(JSON.stringify(modData.inputElementIds)),
    outputElements: JSON.parse(JSON.stringify(modData.outputElementIds)),
  });
  console.log('funcElement created:', funcElement);

  if (funcElement) {
    currentFunctionToPlace = funcElement;
    isPlacingFunction = true;
    console.log('isPlacingFunction set to true');

    // 禁用模块面板的点击事件，让点击可以传到画布
    const modulePanel = document.getElementById('module-panel');
    const moduleList = document.getElementById('module-list');
    const moduleItems = document.querySelectorAll('.module-item');
    modulePanel.style.pointerEvents = 'none';
    moduleList.style.pointerEvents = 'none';
    moduleItems.forEach((item) => (item.style.pointerEvents = 'none'));

    document.getElementById('status-bar').textContent = `请点击放置模块 "${modData.name}"（ESC取消）`;
  }
}

/**
 * 保存模块到服务器
 */
async function saveModuleToServer(modData) {
  try {
    const response = await fetch('/api/save-module', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(modData),
    });
    const result = await response.json();
    console.log('模块保存到服务器:', result);
  } catch (error) {
    console.error('保存模块到服务器失败:', error);
  }
}

/**
 * 从服务器加载模块
 */
async function loadModulesFromServer() {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const response = await fetch('/api/load-modules', {
      signal: controller.signal,
    });
    clearTimeout(timeout);
    const result = await response.json();
    if (result.modules) {
      // 仅在模块列表发生变化时更新，防止界面闪烁
      if (JSON.stringify(savedModules) !== JSON.stringify(result.modules)) {
        savedModules = result.modules;
        updateModulePanel();
        console.log('从服务器加载并更新模块:', savedModules);
      }
    }
  } catch (error) {
    console.error('从服务器加载模块失败:', error);
  }
}

// 持续渲染循环（帧率刷新）
function startRenderLoop() {
  function loop() {
    if (isSignalAnimating) {
      updateSignalAnimation(performance.now());
    }

    // 根据当前状态确定框选矩形
    let selectionRect = null;
    if (isSelecting) {
      selectionRect = {
        x: Math.min(selectionStart.x, selectionEnd.x),
        y: Math.min(selectionStart.y, selectionEnd.y),
        width: Math.abs(selectionEnd.x - selectionStart.x),
        height: Math.abs(selectionEnd.y - selectionStart.y),
      };
    }

    // 根据当前状态确定临时元素（放置中或粘贴中）
    let tempElement = null;
    if (isPlacingElement && currentElementToPlace) {
      tempElement = currentElementToPlace;
    } else if (isPlacingFunction && currentFunctionToPlace) {
      tempElement = currentFunctionToPlace;
    }

    // 基础渲染
    render(
      ctx,
      elements,
      wires,
      selectedElement,
      selectedWire,
      selectionRect,
      selectedElements,
      isPasting ? clipboardElements : [],
      isPasting ? pasteOffset : null,
      isPasting,
      zoom,
      camera,
      signalAnimation,
    );

    // 绘制临时元素（正在放置的元件）
    if (tempElement) {
      drawTemporaryElement(ctx, tempElement);
    }

    // 绘制正在绘制的导线
    if (isDrawingWire && wireStart) {
      const canvasWidth = ctx.canvas.width;
      const canvasHeight = ctx.canvas.height;
      const endX = (mousePos.x - canvasWidth / 2) / zoom + camera.x;
      const endY = (mousePos.y - canvasHeight / 2) / zoom + camera.y;

      ctx.save();
      ctx.translate(canvasWidth / 2, canvasHeight / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-camera.x, -camera.y);

      ctx.beginPath();
      ctx.moveTo(wireStart.x, wireStart.y);
      ctx.lineTo(endX, endY);
      ctx.strokeStyle = '#00ffff';
      ctx.lineWidth = 2 / zoom;
      ctx.stroke();

      ctx.restore();
    }

    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

// 初始化应用
(async function () {
  await init();
  startRenderLoop();
})();
