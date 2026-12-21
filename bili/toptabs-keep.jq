def isrec: ((.name // "") == "推荐") or ((.tab_id // "") == "推荐tab") or (((.uri // "") | test("^bilibili://pegasus/promo([/?]|$)")));
def islive: ((.name // "") == "直播") or ((.tab_id // "") == "直播tab") or (((.uri // "") | test("^bilibili://live/home([/?]|$)")));
def ishot: ((.name // "") == "热门") or ((.tab_id // "") == "hottopic") or (((.uri // "") | test("^bilibili://pegasus/hottopic([/?]|$)")));
def isbg: ((.name // "") == "追番") or ((.name // "") == "动画") or ((.tab_id // "") == "bangumi") or (((.uri // "") | test("^bilibili://pgc/(home|bangumi)")));
def isfilm: ((.name // "") == "影视") or ((.tab_id // "") == "film") or (((.uri // "") | test("^bilibili://pgc/cinema")));
def reindex: to_entries | map(.value + {pos: (.key + 1)});
.data.tab as $tabs
| ($tabs | map(select(isrec)) | .[0]) as $rec
| if $rec == null then .
  else
    ($tabs | map(select(islive)) | .[0]) as $live
    | ($tabs | map(select(ishot)) | .[0]) as $hot
    | ($tabs | map(select(isbg)) | .[0]) as $bg
    | ($tabs | map(select(isfilm)) | .[0]) as $film
    | ([$rec, $live, $hot, $bg, $film] | map(select(. != null))) as $next
    | if ($next | length) >= 3 then
        .data.tab = ($next | reindex | map(del(.default_selected)))
        | .data.tab[0].default_selected = 1
      else . end
    | .data.top as $top
    | (($top // []) | map(select((.name // "") == "消息" or (.tab_id // "") == "消息top")) | reindex) as $msg
    | if ($msg | length) > 0 then .data.top = $msg else . end
    | .data.bottom as $bottom
    | (($bottom // []) | map(select((.name // "") == "首页" or (.name // "") == "关注" or (.name // "") == "我的" or (.name // "") == "动态" or (.tab_id // "") == "home" or (.tab_id // "") == "dynamic" or (.tab_id // "") == "我的bottom")) | reindex) as $keep
    | if ($keep | length) >= 3 then .data.bottom = $keep else . end
  end
