(function () {
  'use strict';

  // ============ 時刻ユーティリティ ============

  // KOT の HH.MM 記法（8.10 = 8時間10分）を分に変換
  function hhmmToMinutes(val) {
    if (val === null || val === undefined || isNaN(val)) return 0;
    const h = Math.floor(Math.abs(val));
    const m = Math.round((Math.abs(val) % 1) * 100);
    return (val < 0 ? -1 : 1) * (h * 60 + m);
  }

  // 分を "Xh YYm" 形式で表示
  function formatMinutes(totalMinutes) {
    if (totalMinutes === null || isNaN(totalMinutes)) return '--';
    const negative = totalMinutes < 0;
    const abs = Math.abs(Math.round(totalMinutes));
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return `${negative ? '-' : ''}${h}h ${String(m).padStart(2, '0')}m`;
  }

  // ============ localStorage 管理 ============

  function getCurrentYearMonth() {
    const dateCell = document.querySelector('td[data-ht-sort-index="FULL_DATE"]');
    if (dateCell) {
      const match = dateCell.textContent.trim().match(/(\d{2})\/(\d{2})/);
      if (match) {
        const month = parseInt(match[1], 10);
        const now = new Date();
        let year = now.getFullYear();
        if (month === 12 && now.getMonth() === 0) year--;
        return `${year}-${String(month).padStart(2, '0')}`;
      }
    }
    return null;
  }

  // 値は分（整数）で保存。_v:1 がなければ旧形式（HH.MM小数）とみなしてマイグレーション
  function loadSavedInputs() {
    try {
      const yearMonth = getCurrentYearMonth();
      if (!yearMonth) return {};
      const key = `kot-remaining-${yearMonth}`;
      const saved = localStorage.getItem(key);
      if (saved) {
        cleanupOldData(yearMonth);
        const data = JSON.parse(saved);
        if (!data._v) {
          // 旧形式: HH.MM小数 → 分に変換してマイグレーション
          const migrated = { _v: 1 };
          Object.entries(data).forEach(([date, val]) => {
            migrated[date] = hhmmToMinutes(parseFloat(val));
          });
          localStorage.setItem(key, JSON.stringify(migrated));
          return migrated;
        }
        return data;
      }
    } catch (e) {
      console.log('KOT拡張: 保存データ読み込みエラー', e);
    }
    return {};
  }

  function saveInputs(inputs) {
    try {
      const yearMonth = getCurrentYearMonth();
      if (!yearMonth) return;
      localStorage.setItem(`kot-remaining-${yearMonth}`, JSON.stringify({ _v: 1, ...inputs }));
    } catch (e) {
      console.log('KOT拡張: 保存エラー', e);
    }
  }

  function cleanupOldData(currentYearMonth) {
    try {
      const [cy, cm] = currentYearMonth.split('-').map(Number);
      const keys = [];
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('kot-remaining-')) keys.push(key);
      }
      keys.forEach((key) => {
        const match = key.match(/kot-remaining-(\d{4})-(\d{2})/);
        if (match) {
          const diffMonths = (cy - parseInt(match[1], 10)) * 12 + (cm - parseInt(match[2], 10));
          if (diffMonths > 3) localStorage.removeItem(key);
        }
      });
    } catch (e) {}
  }

  // ============ 実働時間計算 ============

  function calcWorkMinutes(timeIn, timeOut, breaks) {
    if (!timeIn || !timeOut) return null;
    const toMin = (t) => {
      const [h, m] = t.split(':').map(Number);
      return h * 60 + m;
    };
    let total = toMin(timeOut) - toMin(timeIn);
    if (total < 0) total += 24 * 60;
    breaks.forEach(([bs, be]) => {
      if (!bs || !be) return;
      let dur = toMin(be) - toMin(bs);
      if (dur < 0) dur += 24 * 60;
      total -= dur;
    });
    return Math.max(0, total);
  }

  function addBreakRow(container, onUpdate) {
    const row = document.createElement('div');
    row.className = 'kot-break-row';
    row.innerHTML = `
      <input type="time" class="kot-break-start">
      <span>〜</span>
      <input type="time" class="kot-break-end">
      <button class="kot-break-remove" title="削除">×</button>
    `;
    container.appendChild(row);
    row.querySelectorAll('input[type="time"]').forEach((inp) =>
      inp.addEventListener('change', onUpdate)
    );
    row.querySelector('.kot-break-remove').addEventListener('click', () => {
      row.remove();
      onUpdate();
    });
  }

  function initCalcSection(section, panel, date, baseMinutes, confirmedMinutes, remainingDays) {
    const breaksContainer = section.querySelector('.kot-breaks');
    const resultEl = section.querySelector('.kot-calc-val');

    function update() {
      const timeIn = section.querySelector('.kot-time-in').value;
      const timeOut = section.querySelector('.kot-time-out').value;
      const breaks = [];
      section.querySelectorAll('.kot-break-row').forEach((row) => {
        breaks.push([
          row.querySelector('.kot-break-start').value,
          row.querySelector('.kot-break-end').value,
        ]);
      });
      const minutes = calcWorkMinutes(timeIn, timeOut, breaks);
      if (minutes !== null) {
        resultEl.textContent = formatMinutes(minutes);
        resultEl.dataset.minutes = minutes;
      } else {
        resultEl.textContent = '--';
        resultEl.dataset.minutes = '';
      }
    }

    addBreakRow(breaksContainer, update);

    section.querySelector('.kot-time-in').addEventListener('change', update);
    section.querySelector('.kot-time-out').addEventListener('change', update);

    section.querySelector('.kot-break-add-btn').addEventListener('click', () => {
      addBreakRow(breaksContainer, update);
    });

    section.querySelector('.kot-clear-btn').addEventListener('click', () => {
      section.querySelector('.kot-time-in').value = '';
      section.querySelector('.kot-time-out').value = '';
      breaksContainer.innerHTML = '';
      addBreakRow(breaksContainer, update);
      resultEl.textContent = '--';
      resultEl.dataset.minutes = '';
    });

    section.querySelector('.kot-apply-btn').addEventListener('click', () => {
      const minutes = parseInt(resultEl.dataset.minutes, 10);
      if (isNaN(minutes)) return;
      const hInput = panel.querySelector(`.kot-error-input-h[data-date="${date}"]`);
      const mInput = panel.querySelector(`.kot-error-input-m[data-date="${date}"]`);
      hInput.value = Math.floor(minutes / 60);
      mInput.value = minutes % 60;
      hInput.dispatchEvent(new Event('input'));
      section.style.display = 'none';
    });
  }

  // ============ データ取得 ============

  function getMonthlyData() {
    let baseHours = null;
    let confirmedTotal = null;

    document.querySelectorAll('tr').forEach((tr) => {
      tr.querySelectorAll('td').forEach((td) => {
        const val = parseFloat(td.textContent.trim());
        if (val >= 100 && val <= 200 && baseHours === null) {
          baseHours = val;
          const custom7 = tr.querySelector('td.custom7');
          if (custom7) {
            const c7val = parseFloat(custom7.textContent.trim());
            if (!isNaN(c7val)) confirmedTotal = c7val;
          }
        }
      });
    });

    return { baseHours, confirmedTotal };
  }

  function parseDailyRows() {
    const rows = document.querySelectorAll(
      'div.htBlock-adjastableTableF_inner table tbody tr'
    );
    const days = [];

    rows.forEach((tr) => {
      const dateCell = tr.querySelector('td[data-ht-sort-index="FULL_DATE"]');
      if (!dateCell) return;
      const dateText = dateCell.textContent.trim();
      if (!dateText) return;

      const shoteiCell = tr.querySelector('td[data-ht-sort-index="CUSTOM_DISPLAY_NAME_1"]');
      const startCell = tr.querySelector('td[data-ht-sort-index="START_TIMERECORD"]');
      const endCell = startCell ? startCell.nextElementSibling : null;
      const scheduleCell = tr.querySelector('td[data-ht-sort-index="SCHEDULE"]');

      const shoteiText = shoteiCell ? shoteiCell.textContent.trim() : '';
      const shoteiValue = shoteiText ? parseFloat(shoteiText) : null;
      const hasStart = startCell && startCell.textContent.trim() !== '';
      const hasEnd = endCell && endCell.textContent.trim() !== '';
      const scheduleText = scheduleCell ? scheduleCell.textContent.trim() : '';

      const isWorkDay =
        scheduleText.includes('フレックス') ||
        (scheduleText.includes('勤務') && !scheduleText.includes('休日'));

      const isSchedulePending = scheduleText.includes('[申]');
      const isError = (hasStart && shoteiValue === null) || isSchedulePending;

      const dateMatch = dateText.match(/(\d{2})\/(\d{2})/);
      days.push({
        date: dateText,
        month: dateMatch ? parseInt(dateMatch[1], 10) : null,
        day: dateMatch ? parseInt(dateMatch[2], 10) : null,
        shotei: shoteiValue,
        isError,
        hasStart,
        hasEnd,
        isWorkDay,
      });
    });

    return days;
  }

  function calcRemainingWorkDays(days) {
    const now = new Date();
    const todayMonth = now.getMonth() + 1;
    const todayDay = now.getDate();
    let todayFinished = false;
    let remainingDays = 0;

    days.forEach((d) => {
      if (d.month === null || d.day === null || !d.isWorkDay) return;
      const isToday = d.month === todayMonth && d.day === todayDay;
      const isFuture =
        d.month > todayMonth || (d.month === todayMonth && d.day > todayDay);

      if (isToday) {
        // 今日はまだ退勤していなければ（出勤前・出勤中どちらも）残り日数に含める
        if (d.hasEnd) {
          todayFinished = true;
        } else {
          remainingDays++;
        }
        return;
      }

      if (isFuture && d.shotei === null && !d.isError) remainingDays++;
    });

    return { remainingDays, todayFinished };
  }

  // ============ パネル作成 ============

  function createPanel() {
    const existing = document.getElementById('kot-remaining-panel');
    if (existing) existing.remove();

    const { baseHours, confirmedTotal } = getMonthlyData();
    if (baseHours === null) return;

    const safeConfirmed = confirmedTotal !== null ? confirmedTotal : 0;
    const days = parseDailyRows();
    const errorDays = days.filter((d) => d.isError);
    const { remainingDays, todayFinished } = calcRemainingWorkDays(days);

    const savedInputs = loadSavedInputs();

    // 分単位で計算
    const baseMinutes = hhmmToMinutes(baseHours);
    const confirmedMinutes = hhmmToMinutes(safeConfirmed);

    let initialManualMinutes = 0;
    errorDays.forEach((d) => {
      if (savedInputs[d.date] !== undefined) {
        initialManualMinutes += parseInt(savedInputs[d.date], 10) || 0;
      }
    });

    const initialTotalMinutes = confirmedMinutes + initialManualMinutes;
    const initialRemainingMinutes = baseMinutes - initialTotalMinutes;
    const perDayMinutes = remainingDays > 0 ? initialRemainingMinutes / remainingDays : 0;
    const todayNote = todayFinished ? '（退勤済みの今日を含まず）' : '（今日を含む）';

    let errorInputsHTML = '';
    if (errorDays.length > 0) {
      errorInputsHTML = `
        <div class="kot-error-section">
          <label>⚠ 未確定の日（実働時間を入力）</label>
          ${errorDays
            .map((d) => {
              const savedMin = savedInputs[d.date] !== undefined
                ? parseInt(savedInputs[d.date], 10) || 0
                : null;
              const savedH = savedMin !== null ? Math.floor(savedMin / 60) : '';
              const savedM = savedMin !== null ? savedMin % 60 : '';
              return `
            <div class="kot-error-row">
              <span>${d.date}</span>
              <input type="number" min="0" max="23"
                     class="kot-error-input-h" data-date="${d.date}"
                     value="${savedH}" placeholder="0" />
              <span>h</span>
              <input type="number" min="0" max="59"
                     class="kot-error-input-m" data-date="${d.date}"
                     value="${savedM}" placeholder="00" />
              <span>m</span>
              <button class="kot-calc-btn" data-date="${d.date}" title="時刻から計算">⏱</button>
            </div>
            <div class="kot-calc-section" data-calc-date="${d.date}" style="display:none">
              <div class="kot-calc-times">
                <label>出勤<input type="time" class="kot-time-in"></label>
                <label>退勤<input type="time" class="kot-time-out"></label>
              </div>
              <div class="kot-breaks"></div>
              <button class="kot-break-add-btn">＋ 休憩追加</button>
              <div class="kot-calc-result">
                実働: <span class="kot-calc-val">--</span>
                <button class="kot-apply-btn">適用</button>
                <button class="kot-clear-btn">クリア</button>
              </div>
            </div>
          `;
            })
            .join('')}
        </div>
      `;
    }

    const panel = document.createElement('div');
    panel.id = 'kot-remaining-panel';
    panel.innerHTML = `
      <button class="kot-toggle" title="折りたたみ">−</button>
      <h3>🚪定時退社プロトコル</h3>
      <div class="kot-body">
        <div class="kot-row">
          <span>基準時間</span>
          <span>${formatMinutes(baseMinutes)}</span>
        </div>
        <div class="kot-row">
          <span>確定済み</span>
          <span id="kot-confirmed">${formatMinutes(confirmedMinutes)}</span>
        </div>
        <div class="kot-row" id="kot-manual-row" style="${initialManualMinutes > 0 ? '' : 'display:none'}">
          <span>手入力分</span>
          <span id="kot-manual">${formatMinutes(initialManualMinutes)}</span>
        </div>
        <div class="kot-row total">
          <span>見込合計</span>
          <span id="kot-total">${formatMinutes(initialTotalMinutes)}</span>
        </div>
        <div class="kot-row remaining">
          <span>残り</span>
          <span id="kot-remaining">${formatMinutes(initialRemainingMinutes)}</span>
        </div>
        <div class="kot-row perday" id="kot-perday-row">
          <span>📅 残り <span id="kot-days">${remainingDays}</span>日</span>
          <span>→ 1日 <span id="kot-perday">${formatMinutes(perDayMinutes)}</span></span>
        </div>
        <div class="kot-row" style="font-size:11px; color:#999;">
          <span id="kot-today-note">${todayNote}</span>
        </div>
        ${errorInputsHTML}
      </div>
    `;

    document.body.appendChild(panel);

    // ⏱ ボタン: 計算機セクションを開閉
    panel.querySelectorAll('.kot-calc-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const date = btn.dataset.date;
        const section = panel.querySelector(`.kot-calc-section[data-calc-date="${date}"]`);
        const isOpen = section.style.display !== 'none';
        section.style.display = isOpen ? 'none' : 'block';
        if (!isOpen && !section.dataset.initialized) {
          section.dataset.initialized = '1';
          initCalcSection(section, panel, date, baseMinutes, confirmedMinutes, remainingDays);
        }
      });
    });

    panel.querySelector('.kot-toggle').addEventListener('click', () => {
      panel.classList.toggle('collapsed');
      panel.querySelector('.kot-toggle').textContent =
        panel.classList.contains('collapsed') ? '＋' : '−';
    });

    panel.querySelectorAll('.kot-error-input-h, .kot-error-input-m').forEach((input) => {
      input.addEventListener('input', () => {
        const allInputs = {};
        panel.querySelectorAll('.kot-error-input-h').forEach((hEl) => {
          const date = hEl.dataset.date;
          const mEl = panel.querySelector(`.kot-error-input-m[data-date="${date}"]`);
          const h = hEl.value !== '' ? parseInt(hEl.value, 10) : 0;
          const m = mEl && mEl.value !== '' ? parseInt(mEl.value, 10) : 0;
          if (hEl.value !== '' || (mEl && mEl.value !== '')) {
            allInputs[date] = h * 60 + m;
          }
        });
        saveInputs(allInputs);
        recalculate(baseMinutes, confirmedMinutes, remainingDays);
      });
    });

    updateColors(initialRemainingMinutes, perDayMinutes);
  }

  // ============ 再計算 ============

  function recalculate(baseMinutes, confirmedMinutes, remainingDays) {
    let manualMinutes = 0;

    document.querySelectorAll('.kot-error-input-h').forEach((hEl) => {
      const date = hEl.dataset.date;
      const mEl = document.querySelector(`.kot-error-input-m[data-date="${date}"]`);
      const h = hEl.value !== '' ? parseInt(hEl.value, 10) : 0;
      const m = mEl && mEl.value !== '' ? parseInt(mEl.value, 10) : 0;
      if (hEl.value !== '' || (mEl && mEl.value !== '')) {
        manualMinutes += h * 60 + m;
      }
    });

    const totalMinutes = confirmedMinutes + manualMinutes;
    const remainingMinutes = baseMinutes - totalMinutes;
    const perDayMinutes = remainingDays > 0 ? remainingMinutes / remainingDays : 0;

    document.getElementById('kot-manual').textContent = formatMinutes(manualMinutes);
    document.getElementById('kot-manual-row').style.display = manualMinutes > 0 ? 'flex' : 'none';
    document.getElementById('kot-total').textContent = formatMinutes(totalMinutes);
    document.getElementById('kot-remaining').textContent = formatMinutes(remainingMinutes);
    document.getElementById('kot-perday').textContent = formatMinutes(perDayMinutes);

    updateColors(remainingMinutes, perDayMinutes);
  }

  function updateColors(remainingMinutes, perDayMinutes) {
    const remainingEl = document.getElementById('kot-remaining');
    if (remainingEl) {
      if (remainingMinutes <= 0) {
        remainingEl.style.color = '#5cb85c';
      } else if (remainingMinutes <= 16 * 60) {
        remainingEl.style.color = '#f0ad4e';
      } else {
        remainingEl.style.color = '#d9534f';
      }
    }

    const perDayEl = document.getElementById('kot-perday');
    if (perDayEl) {
      if (perDayMinutes > 10 * 60) {
        perDayEl.style.color = '#d9534f';
      } else if (perDayMinutes > 8 * 60) {
        perDayEl.style.color = '#f0ad4e';
      } else {
        perDayEl.style.color = '#5cb85c';
      }
    }
  }

  // ============ 起動 ============

  setTimeout(createPanel, 1500);
})();
