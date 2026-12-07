
"use strict";

// ========================================
// TRAP LOG
// データ管理・永続保存
// ========================================

const DB_NAME = "TrapLogDB";
const DB_VERSION = 1;
const STORE_NAME = "records";

let db;
let records = [];
let busy = false;

const $ = (id) => document.getElementById(id);

// ========================================
// データベース接続
// ========================================

function openDatabase() {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(
            DB_NAME,
            DB_VERSION
        );

        request.onupgradeneeded = () => {
            const database = request.result;

            if (!database.objectStoreNames
                .contains(STORE_NAME)) {

                database.createObjectStore(
                    STORE_NAME
                );
            }
        };

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

// ========================================
// データ読み込み
// ========================================

function loadData() {
    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            STORE_NAME,
            "readonly"
        );

        const store = transaction.objectStore(
            STORE_NAME
        );

        const request = store.get("history");

        request.onsuccess = () => {
            resolve(request.result || []);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}

// ========================================
// データ保存
// ========================================

function saveData(data) {
    $("saveStatus").textContent = "保存中…";

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            STORE_NAME,
            "readwrite"
        );

        const store = transaction.objectStore(
            STORE_NAME
        );

        store.put(data, "history");

        transaction.oncomplete = () => {
            $("saveStatus").textContent =
                "端末保存済み";

            resolve();
        };

        transaction.onabort = () => {
            $("saveStatus").textContent =
                "保存エラー";

            reject(transaction.error);
        };
    });
}

// ========================================
// 操作の一時停止
// ========================================

function setBusy(value) {
    busy = value;

    $("saveRecord").disabled = value;
    $("restore").disabled = value;
    $("backup").disabled = value;
    $("csv").disabled = value;
}

// ========================================
// 履歴表示
// ========================================

function renderHistory() {
    const list = $("historyList");

    list.replaceChildren();

    if (records.length === 0) {
        list.textContent =
            "保存された記録はありません";

        return;
    }

    [...records].reverse().forEach(record => {
        const item = document.createElement("p");

        item.textContent =
            `${record.date}\n${record.note}`;

        list.appendChild(item);
    });
}

// ========================================
// 新規メモ保存
// ========================================

async function addRecord() {
    if (busy) return;

    const note = $("recordNote").value.trim();

    if (!note) {
        alert("記録を入力してください");
        return;
    }

    setBusy(true);

    try {
        const nextRecords = [
            ...records,
            {
                date: new Date()
                    .toLocaleString("ja-JP"),

                note: note
            }
        ];

        await saveData(nextRecords);

        records = nextRecords;

        $("recordNote").value = "";

        renderHistory();

    } catch (error) {
        alert("保存に失敗しました");
        console.error(error);

    } finally {
        setBusy(false);
    }
}

// ========================================
// ファイル出力
// ========================================

function downloadFile(content, filename, type) {
    const blob = new Blob([content], {
        type: type
    });

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = filename;

    document.body.appendChild(link);

    link.click();
    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 10000);
}

// ========================================
// JSONバックアップ
// ========================================

function backupData() {
    if (busy) return;

    const backup = {
        version: 1,
        exportedAt: new Date().toISOString(),
        records: records
    };

    downloadFile(
        JSON.stringify(backup, null, 2),
        "trap-log-backup.json",
        "application/json"
    );
}

// ========================================
// JSON復元
// ========================================

async function restoreData(file) {
    if (busy) return;

    setBusy(true);

    try {
        const text = await file.text();

        const data = JSON.parse(text);

        if (
            data.version !== 1 ||
            !Array.isArray(data.records) ||
            !data.records.every(record =>
                record &&
                typeof record.date === "string" &&
                typeof record.note === "string"
            )
        ) {
            throw new Error("Invalid backup");
        }

        const confirmed = confirm(
            "現在の記録をバックアップの内容で" +
            "置き換えますか？"
        );

        if (!confirmed) return;

        await saveData(data.records);

        records = data.records;

        renderHistory();

        alert("復元が完了しました");

    } catch (error) {
        alert("復元に失敗しました");

        console.error(error);

    } finally {
        setBusy(false);
    }
}

// ========================================
// CSV文字列処理
// ========================================

function csvCell(value) {
    let text = String(value ?? "");

    if (/^[=+\-@\t\r\n]/.test(text)) {
        text = "'" + text;
    }

    return '"' +
        text.replace(/"/g, '""') +
        '"';
}

// ========================================
// CSV出力
// ========================================

function exportCSV() {
    if (busy) return;

    const rows = [
        ["日付", "記録"]
    ];

    records.forEach(record => {
        rows.push([
            record.date,
            record.note
        ]);
    });

    const csv = rows.map(row =>
        row.map(csvCell).join(",")
    ).join("\r\n");

    downloadFile(
        "\uFEFF" + csv,
        "trap-log-records.csv",
        "text/csv;charset=utf-8"
    );
}

// ========================================
// 初期化
// ========================================

async function initialize() {
    setBusy(true);

    try {
        db = await openDatabase();

        records = await loadData();

        renderHistory();

        $("saveStatus").textContent =
            "端末内データベース接続済み";

        $("saveRecord").addEventListener(
            "click",
            addRecord
        );

        $("backup").addEventListener(
            "click",
            backupData
        );

        $("csv").addEventListener(
            "click",
            exportCSV
        );

        $("restore").addEventListener(
            "click",
            () => {
                $("restoreFile").click();
            }
        );

        $("restoreFile").addEventListener(
            "change",
            async event => {
                const file = event.target.files[0];

                if (file) {
                    await restoreData(file);
                }

                event.target.value = "";
            }
        );

        setBusy(false);

    } catch (error) {
        $("saveStatus").textContent =
            "データベース接続エラー";

        console.error(error);
    }
}

// ========================================
// アプリ起動
// ========================================

initialize();

// ========================================
// Service Worker登録
// ========================================

if ("serviceWorker" in navigator) {
    window.addEventListener("load", async () => {
        try {
            await navigator.serviceWorker.register(
                "./sw.js"
            );

            await navigator.serviceWorker.ready;

            console.log(
                "オフライン準備完了"
            );

        } catch (error) {
            console.error(
                "Service Worker登録失敗",
                error
            );
        }
    });
}
