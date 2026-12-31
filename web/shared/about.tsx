import { ArrowUpRight } from "lucide-react";

type Product = { name: string; logo: string; href: string; description: string };

export function AboutLexmount({ language, sibling }: { language?: string; sibling: Product }) {
  const zh = language === "zh";
  return <div className="overview-about">
    <h2><a href="https://lexmount.com/" target="_blank" rel="noopener" referrerPolicy="origin">
      <b>{zh ? "关于 Lexmount" : "About Lexmount"}</b><ArrowUpRight size={15} aria-hidden="true" />
    </a></h2>
    <p>{zh ? "我们的基础设施让智能体操作浏览器更快、更准，消耗的 Token 更少。" : "Our Agent infrastructure helps agents use browsers faster and more accurately with fewer tokens."}</p>
    <nav aria-label={zh ? "Lexmount 项目" : "Lexmount projects"}>
      {[
        { name: "Lexmount Browser", logo: "/brand/browser.png", href: "https://browser.lexmount.com/",
          description: zh ? "让智能体在云端运行浏览器" : "Cloud browsers for agents" },
        { name: "Moli", logo: "/brand/moli.png", href: "https://github.com/lexmount/moli",
          description: zh ? "智能体原生浏览器，操作快、定位准、省内存" : "Fast, precise, memory-efficient agent-native browser" },
        { name: "Yours", logo: "/brand/yours.png", href: "https://yours.lexmount.com/artifact-site",
          description: zh ? "托管并分享智能体作品" : "Host and share agent work" },
        sibling,
      ].map(({ name, logo, href, description }) => (
        <a key={name} href={href} target="_blank" rel="noopener" referrerPolicy="origin">
          <img loading="lazy" src={logo} alt="" width={24} height={24} /><b>{name}</b><ArrowUpRight size={14} aria-hidden="true" />
          <span>{description}</span>
        </a>
      ))}
    </nav>
  </div>;
}
