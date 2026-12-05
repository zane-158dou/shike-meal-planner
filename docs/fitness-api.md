# 健身规划 API

`POST /api/plan` 使用原有的 `{preferences,fitness,prompt?,provider?,apiKey?,model?}`。健身规划限单人。`fitness` 中可选 `allergies:string[]`, `exclusions:string[]`, `dietaryPattern:'omnivore'|'vegetarian'|'vegan'|'halal'`, `lactoseFree:boolean`；`preferences.avoid` 同时生效。先尝试本地目录，再视需要最多调用一次模型；失败不会放宽约束。请求 `localOnly:true` 可禁止 AI。不要把身体数据或身份信息写入自由文本备注。

成功返回 `{source:'local'|'ai', recipes, slots, fitnessPlan, nutritionReports, explanation, usage}`。`slots` 仍是 `{id,day,meal,recipe}[]`；每餐有独立 recipe.id。`nutritionReports[recipe.id]` 是服务器确定性核算的 `{target,before,after,status,coverage,ingredients,warnings,...}`。购物清单必须使用返回的最终 `slot.recipe.ingredients`。

`POST /api/fitness`：发送 `{action:'replace'|'recalculate',preferences,fitness,day,meal,recipe}`；day 从 0 开始，meal 为所选中文餐次。replace 使用当前 recipe 避免重复，不调用模型；recalculate 使用提交的单人菜谱及实际份量重新核算，不信任客户端目标、营养信息或报告。返回 `{recipe, report, nutritionReports, fitnessPlan}`；仅替换目标餐，并据最新 slots 汇总营养及采购数量。请求失败时保留原餐次。两端均以 `{error,code}` 返回非 2xx；不可用的本地替换返回 422。

筛选仅依据已列明的食材。无法确认加工配料、交叉接触、过敏安全或清真认证；请核对包装并按需咨询专业人士。营养结果是估算，不是医疗建议。

## 训练日的净活动热量

每个训练日一条 `sessions` 记录，`weekday` 按周日为 0 编号。例：`{"weekday":3,"sport":"walking","minutes":30,"intensity":"medium","mode":"auto"}`。训练面板新增记录默认自动、中等；1–480 分钟。`low/medium/high` 是同一项目内的参考活动，不是个人心率区间。具体参照动作、MET 和活动代码显示在表单中。

净活动 kcal = `(MET − 1) × 3.5 × 体重 kg × 分钟 / 200`，四舍五入为整数。扣掉的 1 MET 代表同期静息消耗，已包含在基础消耗中。例：70 kg 成人按 3.8 MET 在平地步行 30 分钟，约 103 kcal。仅加到该训练日；周平均增量是各次净消耗之和除以 7。非训练日常活动水平不应包含这段训练。

自动时服务端从运动、强度、时长和体重重算，不采信提交的 `estimatedKcal`、`activeKcal` 或 `manualKcal`。手动时传 `mode:"manual", manualKcal:250`；使用设备的**活动**热量，替代估算，不相加。不接受缺失、非有限数或 1–2000 kcal 之外的手动值；自动结果超出规划边界时也提示核对，不截断。旧档案的 `sessions[].activeKcal` 原样作为活动热量；没有 `sessions` 时继续使用 `trainingDays` 和 `trainingCalories`。新面板的 `trainingCalories` 为 0。

提供完整训练记录或没有训练日时，可省略 `trainingCalories`，保存时默认为 0；有训练日但没有 `sessions` 时，仍须传入每次活动热量（1–2000 kcal）。

参考：[体能训练](https://pacompendium.com/conditioning-exercise/)、[步行](https://pacompendium.com/walking/)、[骑行](https://pacompendium.com/bicycling/)、[跑步](https://pacompendium.com/running/)、[水上运动](https://pacompendium.com/water-activities/)，均为 **2024 Adult Compendium，19–59 岁**。力量训练按自重/抗阻动作、混合训练按循环训练、有氧训练按有氧操参照；“其他”只近似轻度跟练或有氧抗阻跟练。不匹配时应使用手动记录。体能、速度、休息时间等会影响实际消耗。60–78 岁仍可使用 Fit，但超出该 MET 表的适用年龄，只能作为粗略参考，可改用设备活动热量；不提供未经验证的年龄修正或临床建议。

固定单车按功率参照 01210 / 01220 / 01236。普拉提只有传统垫上（02103，1.8 MET）和一般练习（02105，2.8 MET）两类合适条目，中、高档共用后者，不将鼓棒混合训练当作高强度普拉提。HIIT 的低、中档共用中等用力条目（02210，7 MET），高档参照剧烈间歇动作（02214，11 MET）；“较轻”仅相对于本项目，并不表示低强度活动。没有依据的第三档不做插值。