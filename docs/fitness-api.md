# 健身规划 API

`POST /api/plan` 使用原有的 `{preferences,fitness,prompt?,provider?,apiKey?,model?}`。健身规划限单人。`fitness` 中可选 `allergies:string[]`, `exclusions:string[]`, `dietaryPattern:'omnivore'|'vegetarian'|'vegan'|'halal'`, `lactoseFree:boolean`；`preferences.avoid` 同时生效。先尝试本地目录，再视需要最多调用一次模型；失败不会放宽约束。请求 `localOnly:true` 可禁止 AI。不要把身体数据或身份信息写入自由文本备注。

成功返回 `{source:'local'|'ai', recipes, slots, fitnessPlan, nutritionReports, explanation, usage}`。`slots` 仍是 `{id,day,meal,recipe}[]`；每餐有独立 recipe.id。`nutritionReports[recipe.id]` 是服务器确定性核算的 `{target,before,after,status,coverage,ingredients,warnings,...}`。购物清单必须使用返回的最终 `slot.recipe.ingredients`。

`POST /api/fitness`：发送 `{action:'replace'|'recalculate',preferences,fitness,day,meal,recipe}`；day 从 0 开始，meal 为所选中文餐次。replace 使用当前 recipe 避免重复，不调用模型；recalculate 使用提交的单人菜谱及实际份量重新核算，不信任客户端目标、营养信息或报告。返回 `{recipe, report, nutritionReports, fitnessPlan}`；仅替换目标餐，并据最新 slots 汇总营养及采购数量。请求失败时保留原餐次。两端均以 `{error,code}` 返回非 2xx；不可用的本地替换返回 422。

筛选仅依据已列明的食材。无法确认加工配料、交叉接触、过敏安全或清真认证；请核对包装并按需咨询专业人士。营养结果是估算，不是医疗建议。