import { Dna, Keyboard, Leaf, MousePointerClick, Sparkles, X } from 'lucide-react';

export function HelpModal({ onClose }: { onClose: () => void }) {
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="help-modal">
        <div className="help-header">
          <div>
            <span className="eyebrow">ECOLOGY OBSERVATORY · GUIDE</span>
            <h2>如何读懂一座会自己演化的生态系统</h2>
          </div>
          <button className="icon-button" onClick={onClose}><X size={18} /></button>
        </div>

        <div className="food-chain-strip">
          {['土壤养分', '植被生物量', '植食者', '捕食者', '尸体与碎屑', '腐食者'].map((label, index) => (
            <div key={label} className={`chain-node chain-${index}`}>
              <span>{label}</span>
              {index < 5 && <b>→</b>}
            </div>
          ))}
          <span className="chain-return">腐食分解与尸体腐烂将养分归还土壤，完成循环</span>
        </div>

        <div className="help-grid">
          <article className="help-card">
            <Leaf size={18} />
            <h3>不是预编排动画，而是局部规则</h3>
            <p>每个智能体只能感知视野半径内的邻居与草地。植食者寻找草场并躲避捕食者；捕食者权衡追捕能耗与猎物收益；腐食者清理尸体并参与养分归还。</p>
          </article>
          <article className="help-card">
            <Dna size={18} />
            <h3>基因变异与涌现式物种分化</h3>
            <p>速度、视野、体型、代谢、繁殖阈值、攻击性、群居与突变率等 10 个基因可遗传并突变。后代基因偏离亲本谱系超过阈值时，诞生新谱系（L-编号）。</p>
          </article>
          <article className="help-card">
            <Sparkles size={18} />
            <h3>用扰动探索生态系统边界</h3>
            <p>试试先施加“持续干旱”，再触发“人工降雨”，观察植被恢复滞后与捕食者—猎物相位振荡。点击“基因冲击”可以观察高突变对谱系爆发的影响。</p>
          </article>
          <article className="help-card">
            <MousePointerClick size={18} />
            <h3>画布交互</h3>
            <p>点击个体查看基因组并开启跟随；拖拽平移镜头；滚轮缩放；点击底部图例可单独隐藏某一营养级；切换到“谱系”着色可直观看到物种分布。</p>
          </article>
        </div>

        <div className="shortcut-section">
          <h3><Keyboard size={15} /> 键盘快捷键</h3>
          <div className="shortcut-grid">
            <span><kbd>Space</kbd> 开始 / 暂停</span>
            <span><kbd>S</kbd> 暂停并单步 +1</span>
            <span><kbd>R</kbd> 按当前种子重置</span>
            <span><kbd>F</kbd> 跟随 / 取消跟随个体</span>
            <span><kbd>滚轮</kbd> 缩放视野</span>
            <span><kbd>拖拽</kbd> 平移镜头</span>
          </div>
        </div>
      </div>
    </div>
  );
}
