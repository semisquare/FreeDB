import type { Database } from "sql.js";
export function seed(db: Database) {
  db.run(`CREATE TABLE 订单明细(订单编号 TEXT PRIMARY KEY NOT NULL, 客户姓名 TEXT, 商品名称 TEXT, 订单状态 TEXT, 订单金额 REAL, 下单日期 DATE, 支付方式 TEXT);
 CREATE TABLE 客户信息(客户姓名 TEXT PRIMARY KEY NOT NULL, 所在城市 TEXT, 会员等级 TEXT, 注册日期 DATE);
 CREATE TABLE 商品目录(商品名称 TEXT PRIMARY KEY NOT NULL, 单价 REAL, 库存 INTEGER, 分类 TEXT);
 CREATE TABLE 库存记录(编号 INTEGER PRIMARY KEY, 商品名称 TEXT, 变动数量 INTEGER, 日期 DATE);
 CREATE TABLE 物流信息(订单编号 TEXT PRIMARY KEY NOT NULL, 配送公司 TEXT, 运送状态 TEXT);`);
  const people =
    "林晓雨 陈子墨 王若曦 张浩然 李思琪 赵明轩 刘诗涵 周宇航 吴欣怡 徐嘉宁 孙泽宇 许安然 郑佳怡 顾一鸣 沈知夏 苏星辰 韩子涵 程远 方晓月 唐可欣".split(
      " ",
    );
  const goods = [
    "无线降噪耳机",
    "机械键盘",
    "智能运动手表",
    "便携蓝牙音箱",
    "超轻无线鼠标",
    "USB-C 扩展坞",
    "4K 显示器",
    "桌面氛围灯",
    "移动电源",
    "平板电脑支架",
    "真无线耳机",
    "便携固态硬盘",
  ];
  const prices = [
    1299, 699, 1599, 399, 259, 329, 2499, 169, 199, 129, 899, 799,
  ];
  const date = (i: number) =>
    new Date(Date.UTC(2026, 11, 27 - i)).toISOString().slice(0, 10);
  people.forEach((p, i) =>
    db.run("INSERT INTO 客户信息 VALUES(?,?,?,?)", [
      p,
      ["上海", "深圳", "杭州", "成都", "北京"][i % 5],
      ["黄金", "白银", "普通"][i % 3],
      date(i * 7),
    ]),
  );
  goods.forEach((p, i) => {
    db.run("INSERT INTO 商品目录 VALUES(?,?,?,?)", [
      p,
      prices[i],
      85 + i * 6,
      ["数码", "外设", "智能设备"][i % 3],
    ]);
    db.run("INSERT INTO 库存记录 VALUES(?,?,?,?)", [
      i + 1,
      p,
      50 + i * 3,
      date(i),
    ]);
  });
  for (let i = 0; i < 128; i++) {
    const n = "ORD-" + (10258 - i),
      j = i % goods.length,
      status = [
        "已完成",
        "运输中",
        "待付款",
        "已完成",
        "处理中",
        "已取消",
        "运输中",
        "已完成",
        "待付款",
        "处理中",
        "已完成",
      ][i % 11];
    db.run("INSERT INTO 订单明细 VALUES(?,?,?,?,?,?,?)", [
      n,
      people[i % 20],
      goods[j],
      status,
      prices[j],
      date(Math.floor(i / 3)),
      ["支付宝", "微信支付", "信用卡", "微信支付", "支付宝"][i % 5],
    ]);
    db.run("INSERT INTO 物流信息 VALUES(?,?,?)", [
      n,
      ["顺丰速运", "京东物流", "中通快递"][i % 3],
      status === "已完成"
        ? "已签收"
        : status === "运输中"
          ? "运输中"
          : "未发货",
    ]);
  }
}
