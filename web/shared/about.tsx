import { ArrowUpRight } from "lucide-react";

type Product = { name: string; logo: string; href: string; description: string; compact?: string };

export function AboutLexmount({ language, sibling }: { language?: string; sibling: Product }) {
  const zh = language === "zh";
  return <div className="overview-about">
    <h2><a href="https://lexmount.com/" target="_blank" rel="noopener" referrerPolicy="origin">
      <b>{zh ? "关于 Lexmount" : "About Lexmount"}</b><ArrowUpRight size={15} aria-hidden="true" />
    </a></h2>
    <p>{zh ? "我们开发能操作浏览器和电脑的智能体应用，也搭建支撑这些应用的基础设施。" : "We build apps that use AI agents to operate browsers and computers, along with the infrastructure those apps run on."}</p>
    <nav aria-label={zh ? "Lexmount 项目" : "Lexmount projects"}>
      {[
        { name: "Lexmount Browser", logo: "/brand/browser.png", href: "https://browser.lexmount.com/",
          description: zh ? "让智能体在云端运行浏览器" : "Cloud browsers for agents", compact: zh ? "云端浏览器" : "Cloud sessions" },
        { name: "Moli", logo: "/brand/moli.png", href: "https://github.com/lexmount/moli",
          description: zh ? "智能体原生浏览器，操作快、定位准、省内存" : "Fast, precise, memory-efficient agent-native browser", compact: zh ? "智能体浏览器，快、准、省内存" : "Fast, precise, low-RAM browser" },
        { name: "Yours", logo: "/brand/yours.png", href: "https://yours.lexmount.com/artifact-site",
          description: zh ? "托管并分享智能体作品" : "Host and share agent work", compact: zh ? "分享智能体作品" : "Share agent work" },
        sibling,
      ].map(({ name, logo, href, description, compact }) => (
        <a key={name} href={href} target="_blank" rel="noopener" referrerPolicy="origin">
          <img src={logo} alt="" width={24} height={24} /><b>{name}</b><ArrowUpRight size={14} aria-hidden="true" />
          <span className={compact ? "full-copy" : undefined}>{description}</span>
          {compact && <span className="compact-copy">{compact}</span>}
        </a>
      ))}
    </nav>
  </div>;
}
