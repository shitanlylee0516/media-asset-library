"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  HardDrive,
  Disc,
  Video,
  Search,
  X,
  Copy,
  FolderSearch,
} from "lucide-react";
import { getTagsArray } from "@/lib/tags";

interface Asset {
  id: number;
  filename: string;
  filepath: string;
  disk: string;
  year: string;
  project_name: string;
  category: string;
  content_text: string;
  tags: string;
  file_size: number;
  file_ext: string;
  created_at: string;
  updated_at: string;
}

interface SearchResult {
  assets: Asset[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
}

interface Categories {
  byYear: { year: string; count: number }[];
  byDisk: { disk: string; count: number }[];
  topTags: { tag: string; count: number }[];
}

function formatSize(bytes: number): string {
  if (bytes === 0) return "-";
  if (bytes < 1024) return bytes + " B";
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
  if (bytes < 1024 * 1024 * 1024) return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}

export default function Home() {
  const [keyword, setKeyword] = useState("");
  const [year, setYear] = useState("");
  const [disk, setDisk] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [categories, setCategories] = useState<Categories | null>(null);
  const [selectedAsset, setSelectedAsset] = useState<Asset | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [activeTab, setActiveTab] = useState<"year" | "disk">("year");
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const modalRef = useRef<HTMLDivElement>(null);

  const search = useCallback(
    async (page = 1) => {
      setLoading(true);
      setError(null);
      try {
        const params = new URLSearchParams();
        if (keyword) params.set("keyword", keyword);
        if (year) params.set("year", year);
        if (disk) params.set("disk", disk);
        params.set("page", page.toString());

        const res = await fetch(`/api/assets?${params.toString()}`);
        const data = await res.json();
        setResult(data);
      } catch (e) {
        console.error(e);
        setError("搜索失败，请稍后重试");
      } finally {
        setLoading(false);
      }
    },
    [keyword, year, disk]
  );

  const fetchCategories = useCallback((diskFilter: string = "", yearFilter: string = "") => {
    fetch(`/api/categories?disk=${diskFilter}&year=${yearFilter}`)
      .then((res) => res.json())
      .then(setCategories)
      .catch(console.error);
  }, []);

  useEffect(() => {
    search();
    fetchCategories();
  }, [search, fetchCategories]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "/" && !showModal && document.activeElement?.tagName !== "INPUT") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape" && showModal) {
        setShowModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showModal]);

  useEffect(() => {
    if (showModal && modalRef.current) {
      const focusableElements = modalRef.current.querySelectorAll<HTMLElement>(
        'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'
      );
      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];

      firstElement?.focus();

      const handleTabKey = (e: KeyboardEvent) => {
        if (e.key !== "Tab") return;
        if (e.shiftKey) {
          if (document.activeElement === firstElement) {
            e.preventDefault();
            lastElement?.focus();
          }
        } else {
          if (document.activeElement === lastElement) {
            e.preventDefault();
            firstElement?.focus();
          }
        }
      };

      modalRef.current.addEventListener("keydown", handleTabKey);
      return () => modalRef.current?.removeEventListener("keydown", handleTabKey);
    }
  }, [showModal]);

  const handleImport = async () => {
    const mdPath = prompt("请输入综合.md文件路径:", "e:/VSCode_vault/media-asset-library/数据/综合.md");
    if (!mdPath) return;

    setImporting(true);
    try {
      const res = await fetch("/api/import", {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=utf-8" },
        body: JSON.stringify({ filepath: mdPath }),
      });
      const data = await res.json();
      if (data.success) {
        alert(`导入成功：新增 ${data.inserted || 0}，更新 ${data.updated || 0}，未变 ${data.unchanged || 0}`);
        search();
        fetchCategories();
      } else {
        alert("导入失败: " + data.error);
      }
    } catch (e) {
      alert("导入失败");
    } finally {
      setImporting(false);
    }
  };

  const handleCopyPath = (filepath: string) => {
    navigator.clipboard.writeText(filepath);
  };

  const handleOpenFolder = async (filepath: string) => {
    try {
      await fetch("/api/open-folder", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filepath }),
      });
    } catch (e) {
      console.error("Failed to open folder:", e);
    }
  };

  const openDetail = (asset: Asset) => {
    setSelectedAsset(asset);
    setShowModal(true);
  };

  return (
    <div className="app-container">
      <header className="app-header">
        <div className="header-left">
          <h1>媒体素材库</h1>
          {year && <span className="current-filter"><HardDrive size={16} /> {year}年</span>}
          {disk && <span className="current-filter"><Disc size={16} /> {disk}盘</span>}
        </div>
        <div className="header-right">
          <button
            className="btn btn-secondary"
            onClick={handleImport}
            disabled={importing}
          >
            {importing ? "导入中..." : "导入 md"}
          </button>
        </div>
      </header>

      <div className="main-layout">
        <aside className="sidebar" aria-label="搜索筛选">
          <div className="search-section">
            <h3 className="sr-only">搜索筛选</h3>
            <div className="search-input-wrapper">
              <Search size={18} className="search-icon" />
              <input
                ref={searchInputRef}
                type="text"
                className="search-input"
                placeholder="搜索素材..."
                value={keyword}
                onChange={(e) => setKeyword(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && search()}
                aria-label="搜索素材"
              />
            </div>
            <div className="filter-row">
              <select
                className="filter-select"
                value={year}
                onChange={(e) => {
                  setYear(e.target.value);
                  fetch(`/api/categories?disk=${disk}`)
                    .then((res) => res.json())
                    .then(setCategories)
                    .catch(console.error);
                }}
              >
                <option value="">全部年份</option>
                {categories?.byYear.map((y) => (
                  <option key={y.year} value={y.year}>
                    {y.year} ({y.count})
                  </option>
                ))}
              </select>
              <select
                className="filter-select"
                value={disk}
                onChange={(e) => {
                  setDisk(e.target.value);
                  fetch(`/api/categories?year=${year}`)
                    .then((res) => res.json())
                    .then(setCategories)
                    .catch(console.error);
                }}
              >
                <option value="">全部盘</option>
                {categories?.byDisk.map((d) => (
                  <option key={d.disk} value={d.disk}>
                    {d.disk}盘 ({d.count})
                  </option>
                ))}
              </select>
            </div>
            <div className="filter-buttons">
              <button className="btn btn-secondary" onClick={() => {
                setYear("");
                setDisk("");
                setKeyword("");
                setActiveTab("year");
                fetchCategories();
                search();
              }}>
                清除
              </button>
              <button className="btn btn-primary" onClick={() => search()}>
                搜索
              </button>
            </div>
          </div>

          <div className="category-tabs">
            <button
              className={`tab-btn ${activeTab === "year" ? "active" : ""}`}
              onClick={() => setActiveTab("year")}
            >
              年份
            </button>
            <button
              className={`tab-btn ${activeTab === "disk" ? "active" : ""}`}
              onClick={() => setActiveTab("disk")}
            >
              盘符
            </button>
          </div>

          <div className="category-list">
            {activeTab === "year" &&
              categories?.byYear.map((y) => (
                <div
                  key={y.year}
                  className={`category-item ${year === y.year ? 'active' : ''}`}
                  onClick={() => { setYear(y.year); search(); }}
                  onKeyDown={(e) => e.key === "Enter" && (setYear(y.year), search())}
                  tabIndex={0}
                  role="button"
                >
                  <span className="folder-icon"><HardDrive size={16} /></span>
                  <span className="category-name">{y.year}</span>
                  <span className="category-count">{y.count}</span>
                </div>
              ))}
            {activeTab === "disk" &&
              categories?.byDisk.map((d) => (
                <div
                  key={d.disk}
                  className={`category-item ${disk === d.disk ? 'active' : ''}`}
                  onClick={() => { setDisk(d.disk); search(); }}
                  onKeyDown={(e) => e.key === "Enter" && (setDisk(d.disk), search())}
                  tabIndex={0}
                  role="button"
                >
                  <span className="folder-icon"><Disc size={16} /></span>
                  <span className="category-name">{d.disk}盘</span>
                  <span className="category-count">{d.count}</span>
                </div>
              ))}
          </div>

          <div className="tag-section">
            <div className="section-title">热门标签</div>
            <div className="tag-cloud">
              {categories?.topTags.slice(0, 30).map((t) => (
                <span
                  key={t.tag}
                  className="tag"
                  onClick={() => { setKeyword(t.tag); search(); }}
                >
                  {t.tag}
                </span>
              ))}
            </div>
          </div>
        </aside>

        <main id="main-content" className="content" aria-label="素材列表">
          <div className="toolbar">
            <span className="stats">
              {result && `共 ${result.total} 条结果`}
              {result && `，第 ${result.page}/${result.totalPages} 页`}
            </span>
          </div>

          {loading ? (
            <div className="loading">加载中...</div>
          ) : error ? (
            <div className="error-message">{error}</div>
          ) : result && result.assets.length > 0 ? (
            <>
              <div className="results">
                {result.assets.map((asset) => (
                  <div
                    key={asset.id}
                    className="asset-item"
                    onClick={() => openDetail(asset)}
                  >
                    <div className="asset-icon"><Video size={28} /></div>
                    <div className="asset-info">
                      <div className="asset-name">{asset.filename}</div>
                      <div className="asset-path">{asset.filepath}</div>
                      {asset.content_text && (
                        <div className="asset-content">{asset.content_text}</div>
                      )}
                      <div className="asset-meta">
                        <span className="meta-badge">{asset.disk}盘</span>
                        <span className="meta-badge">{asset.year}</span>
                        {asset.tags &&
                          getTagsArray(asset.tags)
                            .slice(0, 5)
                            .map((tag) => (
                              <span key={tag} className="meta-tag">
                                {tag}
                              </span>
                            ))}
                      </div>
                    </div>
                    <div className="asset-actions">
                      <button
                        className="icon-btn"
                        onClick={(e) => { e.stopPropagation(); handleCopyPath(asset.filepath); }}
                        title="复制路径"
                        aria-label="复制路径"
                      >
                        <Copy size={16} />
                      </button>
                      <button
                        className="icon-btn"
                        onClick={(e) => { e.stopPropagation(); handleOpenFolder(asset.filepath); }}
                        title="打开文件夹"
                        aria-label="打开文件夹"
                      >
                        <FolderSearch size={16} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div className="pagination">
                <button
                  className="page-btn"
                  disabled={result.page <= 1}
                  onClick={() => search(result.page - 1)}
                >
                  上一页
                </button>
                <span className="page-info">
                  {result.page} / {result.totalPages}
                </span>
                <button
                  className="page-btn"
                  disabled={result.page >= result.totalPages}
                  onClick={() => search(result.page + 1)}
                >
                  下一页
                </button>
              </div>
            </>
          ) : (
            <div className="empty-state">
              <p>暂无数据</p>
              <p className="hint">点击上方&quot;导入 md&quot;导入综合.md文件</p>
            </div>
          )}
        </main>
      </div>

      {showModal && selectedAsset && (
        <div className="modal-overlay" onClick={() => setShowModal(false)} role="dialog" aria-modal="true" aria-labelledby="modal-title">
          <div className="modal-content" ref={modalRef} onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <h2 id="modal-title">素材详情</h2>
              <button className="close-btn" onClick={() => setShowModal(false)} aria-label="关闭">
                <X size={20} />
              </button>
            </div>
            <div className="modal-body">
              <div className="detail-row">
                <label>文件名:</label>
                <span>{selectedAsset.filename}</span>
              </div>
              <div className="detail-row">
                <label>路径:</label>
                <span className="filepath">{selectedAsset.filepath}</span>
              </div>
              <div className="detail-row">
                <label>盘符:</label>
                <span>{selectedAsset.disk}盘</span>
              </div>
              <div className="detail-row">
                <label>年份:</label>
                <span>{selectedAsset.year}</span>
              </div>
              <div className="detail-row">
                <label>文件大小:</label>
                <span>{formatSize(selectedAsset.file_size)}</span>
              </div>
              <div className="detail-row">
                <label>画面内容:</label>
                <span className="content-text">
                  {selectedAsset.content_text || "-"}
                </span>
              </div>
              <div className="detail-row">
                <label>标签:</label>
                <div className="tags-list">
                  {getTagsArray(selectedAsset.tags).map((tag) => (
                    <span key={tag} className="tag">
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
            <div className="modal-actions">
              <button
                className="btn btn-secondary"
                onClick={() => handleCopyPath(selectedAsset.filepath)}
              >
                复制路径
              </button>
              <button
                className="btn btn-primary"
                onClick={() => handleOpenFolder(selectedAsset.filepath)}
              >
                打开文件夹
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}