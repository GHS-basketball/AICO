"use client";

export default function AppError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="crash">
      <h1>页面出错了</h1>
      <p>对话保存在这台浏览器里。可以先重试，不行再刷新。</p>
      <p className="crash-detail">{error.message}</p>
      <button className="btn" type="button" onClick={reset}>
        重试
      </button>
    </main>
  );
}
